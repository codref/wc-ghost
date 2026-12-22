// The page pack: answers questions about the article that is open, from its own text.
//
// Nothing is generated: every answer is sentences, list items or code copied from the page, under the
// heading they come from, with a "Show in page" button. The ranker (rank.js) picks the passage, the
// question type picks the template. When the page doesn't cover the question, the pack stays silent
// and the other layers (PGP topics, site search) answer instead.
import { contentTerms, normalize } from '../assistant/features.js'
import { analyzeQuestion } from './question.js'
import { answerFeatures, indexPage, rankUnits } from './rank.js'
import { predictGBDT, probability } from './cart.js'
import MODEL from './model.json' with { type: 'json' }
import { trainingPairs } from '../assistant/registry.js'

// Words common in the PGP assistant's training phrases: a question made of them is probably for the
// PGP topics, not for the article (a feature of the answer model, which weighs it against the match).
let pgpTerms = null
const PGP_TERMS = () => {
  if (pgpTerms) return pgpTerms
  const counts = new Map()
  for (const [text] of trainingPairs()) for (const term of new Set(contentTerms(normalize(text)))) counts.set(term, (counts.get(term) || 0) + 1)
  return (pgpTerms = new Set([...counts].filter(([, n]) => n >= 4).map(([term]) => term)))
}

// Thresholds on the answer model's probability that the top passage is right.
// Calibrated with scripts/eval-page.mjs (it prints both sides of the trade-off):
export const INTERCEPT_P = 0.7 // answer before the PGP topics and site search
export const FALLBACK_P = 0.45 // answer when nothing else did
export const MAYBE_P = 0.2 //     below that, when nothing else did: say it's a guess and point at the passage

const t = (text) => ({ type: 'text', text })
const SUMMARY = /^(?:tl;?dr|tldr|summary|summari[sz]e(?: (?:this|the))?(?: page| article| post)?|what(?:'s| is) (?:this|the) (?:page|article|post) about|what does (?:this|the) (?:page|article|post) (?:say|cover))[?.!]*$/i
const OUTLINE = /^(?:outline|toc|contents|table of contents|sections|headings|what(?:'s| is) on this page|what are the sections)[?.!]*$/i
const COMMANDS = /^(?:commands?|code|snippets?|(?:show|list|give)(?: me)?(?: the| all)? (?:commands?|code|snippets?)(?: (?:on|in) (?:this|the) (?:page|article|post))?|what (?:are the )?commands(?: do i (?:need|run))?)[?.!]*$/i
const PAGE_WORDS = /\b(this|the) (page|article|post)\b|\bon this page\b/

/** Sentences of a passage ranked by overlap with the question, returned in reading order. */
function bestSentences(unit, q, n = 2) {
  if (unit.type === 'code' || unit.sentences.length <= n) return unit.sentences
  const terms = new Set([...q.terms, ...q.focusTerms])
  const scored = unit.sentences.map((sentence, i) => {
    const words = contentTerms(normalize(sentence))
    const hits = words.filter((word) => terms.has(word)).length
    return { i, sentence, score: hits + (i === 0 ? 0.3 : 0) - words.length / 200 }
  })
  const keep = scored.sort((a, b) => b.score - a.score).slice(0, n).sort((a, b) => a.i - b.i)
  return keep.map((item) => item.sentence)
}

const sectionUnits = (page, unit) => page.sections[unit.section].units.map((i) => page.units[i]).filter((other) => other.type !== 'heading')
const clip = (text, max = 420) => (text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text)

const reveal = (unit, label = 'Show in page') => ({ label, icon: 'search', type: 'reveal', args: { unit: unit.i } })
const copy = (text) => ({ label: 'Copy', icon: 'content_copy', type: 'copy-text', args: { text } })

/** The answer, shaped by question type. Every block quotes the page. */
function compose(page, q, hit, alternatives) {
  const { unit } = hit
  const blocks = [{ type: 'source', heading: unit.headingPath.join(' › ') || page.title }]
  const actions = [reveal(unit)]
  const inSection = sectionUnits(page, unit)
  const codeAfter = inSection.filter((other) => other.type === 'code' && other.i >= unit.i).slice(0, 2)
  const anyCode = codeAfter.length ? codeAfter : inSection.filter((other) => other.type === 'code').slice(0, 2)

  switch (q.qtype) {
    case 'command':
    case 'howto': {
      if (unit.type !== 'code') blocks.push({ type: 'quote', text: clip(bestSentences(unit, q, 2).join(' ')) })
      const code = unit.type === 'code' ? [unit, ...anyCode.filter((other) => other !== unit)].slice(0, 2) : anyCode
      for (const block of code) blocks.push({ type: 'code', text: block.text, lang: block.lang || '' })
      if (code.length) actions.push(copy(code.map((block) => block.text).join('\n')))
      break
    }
    case 'list': {
      const items = inSection.filter((other) => other.type === 'item')
      if (items.length >= 2) blocks.push({ type: 'list', items: items.slice(0, 10).map((item) => clip(item.text, 160)) })
      else blocks.push({ type: 'quote', text: clip(bestSentences(unit, q, 3).join(' ')) })
      break
    }
    case 'where':
      blocks[0] = t(`That's under "${unit.headingPath.join(' › ')}".`)
      blocks.push({ type: 'quote', text: clip(bestSentences(unit, q, 1).join(' '), 240) })
      actions[0] = reveal(unit, 'Take me there')
      break
    default: {
      // an item answers with its whole list (short), with the sentence that introduces it
      if (unit.type === 'item') {
        const siblings = page.units.filter((other) => other.type === 'item' && other.list === unit.list)
        const intro = page.units[siblings[0].i - 1]
        if (intro?.type === 'para' && intro.section === unit.section) blocks.push({ type: 'quote', text: clip(intro.sentences.slice(-1).join(' '), 200) })
        blocks.push({ type: 'list', items: siblings.slice(0, 10).map((item) => clip(item.text, 160)) })
        break
      }
      // code: the section's code in reading order, after the sentence that introduces the first block
      if (unit.type === 'code') {
        const code = inSection.filter((other) => other.type === 'code').slice(0, 3)
        const intro = page.units[code[0].i - 1]
        if (intro && intro.type !== 'heading' && intro.type !== 'code') blocks.push({ type: 'quote', text: clip(intro.sentences.slice(-2).join(' '), 260) })
        for (const block of code) blocks.push({ type: 'code', text: block.text, lang: block.lang || '' })
        actions.push(copy(code.map((block) => block.text).join('\n')))
        break
      }
      // define, why, fact, yesno: the sentences that carry the question's words
      const quoted = clip(bestSentences(unit, q, q.qtype === 'why' ? 3 : 2).join(' '))
      blocks.push({ type: 'quote', text: quoted })
      // "…adding the encrypt hooks:" announces the code below it: show that too
      const next = page.units[unit.i + 1]
      if (/:\s*$/.test(quoted) && next?.type === 'code' && next.section === unit.section) {
        blocks.push({ type: 'code', text: next.text, lang: next.lang || '' })
        actions.push(copy(next.text))
      }
    }
  }
  const suggestions = alternatives.map(({ unit: other }) => `more on ${other.heading}`).slice(0, 2)
  return { blocks, actions, primary: 0, suggestions, title: 'this page' }
}

/**
 * @param {object} page   parsePage() result for the open article
 * @param {object} [model] { rank } boosted trees (defaults to the shipped model)
 */
export function createPagePack(page, model = MODEL, { intercept: interceptP = INTERCEPT_P, fallback: fallbackP = FALLBACK_P, maybe: maybeP = MAYBE_P } = {}) {
  const index = page.index || indexPage(page)
  const vocabulary = new Set(page.units.flatMap((unit) => unit.terms).concat(page.titleTerms))

  /** Best passage and two other sections, with the evidence for answering. */
  const search = (text) => {
    const q = analyzeQuestion(text)
    if (!q.terms.length) return null
    const ranked = rankUnits(page, index, q, model?.rank)
    const answers = ranked.filter(({ unit }) => unit.type !== 'heading')
    const best = answers[0]
    if (!best) return null
    const others = []
    for (const hit of answers.slice(1)) {
      if (hit.unit.section !== best.unit.section && !others.some((other) => other.unit.section === hit.unit.section)) others.push(hit)
      if (others.length >= 2) break
    }
    // a word is known if the page has it, or has another name for it (a concept it names)
    const own = q.words.length ? q.words : q.terms
    const synonymous = (word) => q.concepts.some((concept) => concept.stems.includes(word) && vocabulary.has(concept.token))
    const known = own.filter((word) => vocabulary.has(word) || synonymous(word)).length / own.length
    const pgp = PGP_TERMS()
    const pgpShare = own.filter((word) => pgp.has(word)).length / own.length
    const found = { q, best, others, known, ranked, pgpShare, explicit: PAGE_WORDS.test(normalize(text)) }
    found.confidence = model?.answer ? probability(predictGBDT(model.answer, answerFeatures(found))) : best.score * known
    return found
  }

  const answer = (found) => ({ ...compose(page, found.q, found.best, found.others), source: `page:${found.q.qtype}` })

  const summary = () => {
    // the intro: the first real paragraph (not a one-line "Why this article?")
    const lead = page.units.find((unit) => unit.type === 'para' && unit.terms.length >= 8) || page.units.find((unit) => unit.type === 'para')
    const sections = page.sections.slice(1).filter((s) => s.level <= 2)
    return {
      blocks: [
        { type: 'source', heading: page.title },
        ...(lead ? [{ type: 'quote', text: clip(lead.sentences.slice(0, 2).join(' '), 360) }] : []),
        ...(sections.length ? [t(`${sections.length} sections:`), outlineBlock(sections)] : [])
      ],
      actions: lead ? [reveal(lead)] : [],
      suggestions: ['outline', ...(page.units.some((unit) => unit.type === 'code') ? ['commands'] : [])],
      title: 'this page',
      source: 'page:summary'
    }
  }

  const outlineBlock = (sections) => ({
    type: 'links',
    rows: sections.slice(0, 24).map((s) => ({ title: `${s.level > 2 ? '  ' : ''}${s.heading}`, url: `#unit-${page.units[s.start]?.i ?? 0}`, meta: '' }))
  })

  const commands = () => {
    const code = page.units.filter((unit) => unit.type === 'code')
    if (!code.length) return { blocks: [t('There is no code on this page.')], actions: [], source: 'page:commands' }
    const blocks = []
    let last = -1
    for (const unit of code.slice(0, 8)) {
      if (unit.section !== last) blocks.push({ type: 'source', heading: unit.heading })
      blocks.push({ type: 'code', text: unit.text, lang: unit.lang || '' })
      last = unit.section
    }
    if (code.length > 8) blocks.push(t(`…and ${code.length - 8} more. Ask about a step to see its commands.`))
    return { blocks, actions: [copy(code.map((unit) => unit.text).join('\n\n'))], title: 'this page', source: 'page:commands' }
  }

  const more = (text) => {
    const heading = text.replace(/^more (?:on|about)\s+/i, '').trim().toLowerCase()
    const s = page.sections.find((section) => section.heading.toLowerCase() === heading)
    if (!s) return null
    const units = s.units.map((i) => page.units[i]).filter((unit) => unit.type !== 'heading')
    const blocks = [{ type: 'source', heading: s.path.join(' › ') }]
    for (const unit of units.slice(0, 4)) {
      blocks.push(unit.type === 'code' ? { type: 'code', text: unit.text, lang: unit.lang || '' } : unit.type === 'item' ? { type: 'list', items: [clip(unit.text, 200)] } : { type: 'quote', text: clip(unit.text) })
    }
    return { blocks, actions: units[0] ? [reveal(units[0])] : [], title: 'this page', source: 'page:section' }
  }

  const intercept = (raw, ctx) => {
    if (ctx.host) return null // a tool page: its host answers
    const text = String(raw).trim()
    if (SUMMARY.test(text)) return summary()
    if (OUTLINE.test(text)) return { blocks: [t(`${page.title}:`), outlineBlock(page.sections.slice(1))], actions: [], title: 'this page', source: 'page:outline' }
    if (COMMANDS.test(text)) return commands()
    if (/^more (?:on|about)\s+/i.test(text)) return more(text)
    const found = search(text)
    if (!found) return null
    // Pre-empts the PGP topics and site search, so only when sure.
    return found.confidence >= interceptP ? answer(found) : null
  }

  const fallback = (raw, ctx) => {
    if (ctx.host) return null
    const found = search(raw)
    if (!found) return null
    if (found.confidence >= fallbackP) return answer(found)
    if (found.confidence >= maybeP && found.known >= 0.5) return maybe(found)
    return null
  }

  // The PGP intents are torn between two topics: the page answers if it is as sure as a fallback
  // answer, and at guess level it becomes one more option of the question.
  const contest = (raw, ctx) => {
    if (ctx.host) return null
    const found = search(raw)
    if (!found) return null
    if (found.confidence >= fallbackP) return { ...answer(found), source: `page:contest:${found.q.qtype}` }
    if (found.confidence >= maybeP && found.known >= 0.5) {
      const heading = found.best.unit.heading
      return { option: { label: `On this page: ${heading.length > 40 ? `${heading.slice(0, 38)}…` : heading}`, text: `more on ${heading}` } }
    }
    return null
  }

  /** A guess, said as one: the closest passage, short, and the next candidate as a chip. */
  const maybe = (found) => {
    const { unit } = found.best
    const text = unit.type === 'code' ? null : clip(bestSentences(unit, found.q, 1).join(' '), 220)
    const others = found.others.filter((other) => other.score > 0).slice(0, 1)
    return {
      blocks: [
        t("I'm not sure this page answers that. The closest part:"),
        { type: 'source', heading: unit.headingPath.join(' › ') || page.title },
        text ? { type: 'quote', text } : { type: 'code', text: unit.text, lang: unit.lang || '' }
      ],
      actions: [reveal(unit, 'Show me that part')],
      primary: 0,
      suggestions: [...others.map(({ unit: other }) => `more on ${other.heading}`), 'outline'],
      title: 'this page · a guess',
      source: 'page:maybe'
    }
  }

  return {
    id: 'page',
    page,
    // site search's fallback only offers links: an answer from this page comes first.
    // Intercepts keep registration order (site first: its patterns are exact).
    priority: { fallback: 1 },
    search,
    intercept,
    fallback,
    contest,
    help: (ctx) =>
      ctx.host
        ? []
        : [
            ['tl;dr', 'what this page is about'],
            ['outline', 'its sections'],
            ['commands', 'every code block on it'],
            ['<question>', 'answered from this page, with the passage']
          ],
    greeting: (ctx) =>
      ctx.host
        ? null
        : { blocks: [t(`I've read "${page.title}": ask me about it, or try "tl;dr".`)], suggestions: ['tl;dr', 'outline', ...(page.units.some((unit) => unit.type === 'code') ? ['commands'] : [])] },
    completions: () => ['tl;dr', 'outline', 'commands', ...page.sections.slice(1).map((s) => `more on ${s.heading}`)]
  }
}
