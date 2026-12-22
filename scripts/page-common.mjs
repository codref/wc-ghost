// Shared by train-page.mjs and eval-page.mjs: load the built site, generate labelled questions.
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'
import { parsePage } from '../src/lib/page/parse.js'
import { indexPage } from '../src/lib/page/rank.js'
import { ACTION_VERBS } from '../src/lib/page/question.js'
import { STOPWORDS, mulberry32, normalize, stem, words } from '../src/lib/assistant/features.js'
import { GROUPS } from '../src/lib/page/synonyms.js'

// English sections only (ham-radio is Italian)
export const SECTIONS = ['rated-d', 'articles']
// The hand-labelled test set lives on these pages: never train on them.
export const EVAL_PAGES = new Set([
  'rated-d/deploy-wayland-linux-arch',
  'rated-d/run-llm-on-hetzner',
  'rated-d/deploy-new-arch-linux-lucks-encrypted',
  'rated-d/whatsapp-matrix-bridge-synapse',
  'rated-d/pasteref-a-secure-pastebin'
])

export function siteDir() {
  const i = process.argv.indexOf('--site')
  const dir = i > 0 ? process.argv[i + 1] : process.env.CODREF_SITE_OUT
  if (!dir || !existsSync(dir)) {
    console.error('Usage: --site <hugo output dir> (or CODREF_SITE_OUT). Build it with: hugo --destination <dir>')
    process.exit(1)
  }
  return dir
}

export function loadPages(dir) {
  const pages = []
  for (const section of SECTIONS) {
    const base = join(dir, section)
    if (!existsSync(base)) continue
    for (const slug of readdirSync(base)) {
      const file = join(base, slug, 'index.html')
      if (!existsSync(file)) continue
      const doc = new JSDOM(readFileSync(file, 'utf8')).window.document
      const article = doc.querySelector('article.content')
      if (!article) continue
      const page = parsePage(article)
      if (page.units.length < 3) continue
      page.id = `${section}/${slug}`
      page.index = indexPage(page)
      pages.push(page)
    }
  }
  return pages
}

// ---------------------------------------------------------------- question generation

const SYNONYMS = {
  install: ['setup', 'get', 'set up', 'add'],
  deploy: ['install', 'set up', 'run'],
  configure: ['set up', 'config', 'setup'],
  run: ['start', 'launch', 'execute'],
  create: ['make', 'generate'],
  enable: ['turn on', 'activate'],
  use: ['work with'],
  download: ['get', 'fetch'],
  disk: ['drive'],
  server: ['machine', 'box'],
  partition: ['split'],
  model: ['llm'],
  password: ['passphrase'],
  start: ['run', 'launch']
}

const gerundToBase = (word) => {
  if (!word.endsWith('ing') || word.length < 6) return word
  const stem = word.slice(0, -3)
  if (ACTION_VERBS.has(stem)) return stem
  if (ACTION_VERBS.has(`${stem}e`)) return `${stem}e`
  if (/(.)\1$/.test(stem) && ACTION_VERBS.has(stem.slice(0, -1))) return stem.slice(0, -1)
  return word
}

function paraphrase(text, rand) {
  let out = words(text)
    .map((word) => (SYNONYMS[word] && rand() < 0.35 ? SYNONYMS[word][Math.floor(rand() * SYNONYMS[word].length)] : word))
    .join(' ')
  const content = words(out).filter((word) => !STOPWORDS.has(word))
  if (content.length >= 3 && rand() < 0.25) {
    const drop = content[Math.floor(rand() * content.length)]
    out = words(out).filter((word) => word !== drop).join(' ')
  }
  return out
}

const pick = (list, rand) => list[Math.floor(rand() * list.length)]

// phrase → its group, longest phrases first so "usb flash drive" wins over "drive"
const SWAPS = GROUPS.flatMap((group) => group.filter((phrase) => phrase.length > 2).map((phrase) => [phrase, group])).sort((a, b) => b[0].length - a[0].length)

/** Replaces one phrase that has synonyms by another member of its group (the vocabulary gap of real questions). */
export function swapSynonym(text, rand) {
  const hits = SWAPS.filter(([phrase]) => new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text))
  // a phrase inside a longer matching one ("drive" in "usb flash drive") is not a candidate
  const whole = hits.filter(([phrase]) => !hits.some(([other]) => other !== phrase && other.includes(phrase)))
  if (!whole.length) return text
  const [phrase, group] = pick(whole, rand)
  const others = group.filter((other) => other !== phrase && other.length > 2)
  return others.length ? text.replace(new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`), pick(others, rand)) : text
}

/** How many sections of the page mention a stem (rare = distinctive). */
function sectionFrequency(page) {
  const df = new Map()
  for (const s of page.sections) {
    const seen = new Set()
    for (const i of s.units) for (const word of words(normalize(page.units[i].text))) seen.add(stem(word))
    for (const term of seen) df.set(term, (df.get(term) || 0) + 1)
  }
  return df
}

// words too vague to ask with (on top of the stopwords)
const FILLER = new Set(
  'both nothing being exactly point really thing things much many well even still just like need want make made way good bad sure quite most more less every each other another same while after before because without within between only again never always often already since though although simply actually enough rather first second last next new old now today them they their what your yours mine ours something anything everything someone anyone everyone able going done doing get got let lot lots kind sort bit using used use usually maybe perhaps probably instead almost however therefore otherwise etc way ways time times part parts case cases example examples fact idea'.split(' ')
)

const BODY_TEMPLATES = [
  ['how does {a} {b} work', 'fact'], ['what about {a} {b}', 'fact'], ['{a} {b}', 'fact'], ['{a} {b} {c}', 'fact'],
  ['why {a} {b}', 'why'], ['is {a} {b}', 'yesno'], ['does it {a} {b}', 'yesno'], ['what is the {a} {b}', 'define'],
  ['how do i {a} {b}', 'howto'], ['where does it say {a} {b}', 'where'], ['which {a} {b}', 'fact'], ['how much {a} {b}', 'fact']
]

/** Questions made of a body sentence's most distinctive words, in a random question frame. */
function bodyQuestions(page, section, rand, df, n = 2) {
  const out = []
  const passages = section.units.map((i) => page.units[i]).filter((unit) => unit.type === 'para' || unit.type === 'item' || unit.type === 'quote')
  for (let k = 0; k < n && passages.length; k++) {
    const unit = pick(passages, rand)
    const sentence = pick(unit.sentences, rand)
    const content = [...new Set(words(normalize(sentence)).filter((word) => word.length > 2 && !STOPWORDS.has(word) && !FILLER.has(word) && !/^\d+$/.test(word)))]
    if (content.length < 2) continue
    // keep the rarest words, in sentence order (people ask with the words that matter)
    const keep = content
      .map((word, i) => [word, i, (df.get(stem(word)) || 1) + rand() * 0.7])
      .sort((a, b) => a[2] - b[2])
      .slice(0, 3)
      .sort((a, b) => a[1] - b[1])
      .map(([word]) => word)
    const [template, qtype] = pick(BODY_TEMPLATES, rand)
    const q = template.replace('{a}', keep[0]).replace('{b}', keep[1] || '').replace('{c}', keep[2] || '').replace(/\s+/g, ' ').trim()
    out.push([q, qtype])
  }
  return out
}

/** Rare words of a section's body that its heading doesn't contain: what a reader may ask about. */
function bodyKeywords(page, section, rand, n = 2) {
  const head = new Set(words(normalize(section.path.join(' '))))
  const counts = new Map()
  for (const i of section.units) {
    const unit = page.units[i]
    if (unit.type === 'heading' || unit.type === 'code') continue
    for (const word of words(normalize(unit.text))) {
      if (word.length < 4 || STOPWORDS.has(word) || head.has(word) || /^\d+$/.test(word)) continue
      counts.set(word, (counts.get(word) || 0) + 1)
    }
  }
  // rare on the page = appears in few sections
  const sectionsWith = (word) => page.sections.filter((s) => s.units.some((i) => page.units[i].text.toLowerCase().includes(word))).length
  const ranked = [...counts.keys()].map((word) => [word, sectionsWith(word) + rand() * 0.5]).sort((a, b) => a[1] - b[1])
  return ranked.slice(0, n * 2).map(([word]) => word).sort(() => rand() - 0.5).slice(0, n)
}

/**
 * Questions with known answers, from the structure of a page.
 * @returns [{ q, gold: heading text, qtype, page }]
 */
export function generateQuestions(page, seed = 1, { body = 0, swap = 0 } = {}) {
  const rand = mulberry32(seed)
  const out = []
  const df = body ? sectionFrequency(page) : null
  const add = (q, section, qtype) => {
    let text = paraphrase(q, rand)
    if (swap && rand() < swap) text = swapSynonym(text, rand)
    out.push({ q: text, gold: section.heading, section: section.i, qtype, page: page.id })
  }
  for (const section of page.sections.slice(1)) {
    const content = section.units.map((i) => page.units[i]).filter((unit) => unit.type !== 'heading')
    if (!content.length) continue
    const hasCode = content.some((unit) => unit.type === 'code')
    const items = content.filter((unit) => unit.type === 'item').length
    const heading = normalize(section.heading).replace(/[?:!]+/g, ' ').replace(/\s+/g, ' ').trim()
    const hw = words(heading)
    const verb = gerundToBase(hw[0] || '')
    const isAction = ACTION_VERBS.has(verb)
    const obj = hw.slice(1).join(' ')
    const short = hw.filter((word) => !STOPWORDS.has(word)).slice(-2).join(' ')

    if (/^why\b/.test(heading)) {
      add(heading, section, 'why')
      add(`why ${hw.slice(1).filter((word) => !STOPWORDS.has(word)).join(' ')}`, section, 'why')
    } else if (isAction && obj) {
      add(pick([`how do i ${verb} ${obj}`, `how to ${verb} ${obj}`, `how can i ${verb} ${obj}?`], rand), section, 'howto')
      add(`${verb} ${obj}`, section, 'howto')
      if (hasCode) add(pick([`command to ${verb} ${obj}`, `what command do i run to ${verb} ${obj}`, `${obj} command`, `which command ${verb}s ${obj}`], rand), section, 'command')
      add(pick([`can i ${verb} ${obj}`, `is it possible to ${verb} ${obj}`, `do i need to ${verb} ${obj}`], rand), section, 'yesno')
    } else {
      add(pick([`what is ${heading}`, `what is ${short}`, `tell me about ${short}`, `explain ${heading}`], rand), section, 'define')
      add(pick([`where does it talk about ${short}`, `where is ${short} mentioned`, `section about ${short}`], rand), section, 'where')
      if (hasCode) add(pick([`${short} command`, `show me the ${short} code`, `which command for ${short}`], rand), section, 'command')
    }
    if (items >= 3) add(pick([`what are the ${short}`, `list the ${short}`, `which ${short} are there`, `steps for ${short}`], rand), section, 'list')
    if (content.some((unit) => /\b(because|so that|in order to|reason)\b/i.test(unit.text)) && !/^why\b/.test(heading)) {
      add(`why ${pick([short, obj || short], rand)}`, section, 'why')
    }
    // questions about the body, not the heading: keeps the ranker from only matching headings
    for (const word of bodyKeywords(page, section, rand)) {
      add(
        pick([`what about ${word}`, `${word}`, `what is ${word}`, `where is ${word} mentioned`, `does it use ${word}`, `how is ${word} used`], rand),
        section,
        'fact'
      )
    }
    const kws = bodyKeywords(page, section, rand, 2)
    if (kws.length === 2) add(`${kws[0]} ${kws[1]}`, section, 'fact')
    if (body) for (const [q, qtype] of bodyQuestions(page, section, rand, df, body)) add(q, section, qtype)
  }
  // the fact/where/yesno labels of body questions follow their template
  for (const item of out) {
    if (item.qtype !== 'fact') continue
    if (/^where\b/.test(item.q)) item.qtype = 'where'
    else if (/^does\b/.test(item.q)) item.qtype = 'yesno'
    else if (/^what is\b/.test(item.q)) item.qtype = 'define'
  }
  return out
}

/** Is `unit` an answer to a question whose gold section heading is `gold`? (sub-sections count) */
export const isAnswer = (unit, gold) => unit.type !== 'heading' && unit.headingPath.some((heading) => normalize(heading) === normalize(gold))
