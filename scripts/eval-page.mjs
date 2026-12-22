// Evaluates page question answering and writes docs/page-eval.json.
//   hand set       src/lib/page/corpus/eval.json (real questions, 5 pages never trained on)
//   generated set  template questions on those same 5 pages
// Rankers: BM25 only · BM25 + hand rules (baseline) · boosted trees (shipped model.json)
// Usage: node scripts/eval-page.mjs --site <hugo output dir>
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { QTYPES, analyzeQuestion, rulesQtype } from '../src/lib/page/question.js'
import { rankUnits, questionContext } from '../src/lib/page/rank.js'
import { FALLBACK_P, INTERCEPT_P, MAYBE_P, createPagePack } from '../src/lib/page/pagePack.js'
import { createAssistant } from '../src/lib/assistant/engine.js'
import { registerPack, unregisterPack } from '../src/lib/assistant/packs.js'
import { createSitePack } from '../src/lib/site/sitePack.js'
import { join } from 'node:path'
import { EVAL_PAGES, generateQuestions, isAnswer, loadPages, siteDir } from './page-common.mjs'

const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))
const modelAt = process.argv.indexOf('--model')
const MODEL = JSON.parse(readFileSync(modelAt > 0 ? process.argv[modelAt + 1] : root('src/lib/page/model.json'), 'utf8'))
const REPORT = process.argv.includes('--no-report') ? null : root('docs/page-eval.json')
if (process.env.GHOST_NO_SYNONYMS) console.log('(synonym table off)')
const handAt = process.argv.indexOf('--hand')
const HAND = JSON.parse(readFileSync(handAt > 0 ? process.argv[handAt + 1] : root('src/lib/page/corpus/eval.json'), 'utf8'))
const OFFPAGE = JSON.parse(readFileSync(root('src/lib/page/corpus/offpage.json'), 'utf8'))

const pages = loadPages(siteDir())
const byId = new Map(pages.map((page) => [page.id, page]))
const generated = pages.filter((page) => EVAL_PAGES.has(page.id)).flatMap((page) => generateQuestions(page, 4242))

const RANKERS = {
  'bm25 only': (page, q) => {
    const ctx = questionContext(page, page.index, q)
    return page.units.map((unit) => ({ unit, score: ctx.unitScores.get(unit.i) || 0 })).sort((a, b) => b.score - a.score)
  },
  'bm25 + rules (baseline)': (page, q) => rankUnits(page, page.index, q),
  'boosted trees': (page, q) => rankUnits(page, page.index, q, MODEL.rank)
}

function evaluate(items, ranker, qtypeModel) {
  let hit1 = 0
  let hit3 = 0
  let rr = 0
  const misses = []
  for (const item of items) {
    const page = byId.get(item.page)
    if (!page) throw new Error(`page not in site build: ${item.page}`)
    if (!page.sections.some((s) => s.heading === item.gold)) throw new Error(`no section "${item.gold}" on ${item.page}`)
    const q = analyzeQuestion(item.q, qtypeModel)
    // rank sections by their best passage
    const seen = []
    for (const { unit } of ranker(page, q)) {
      if (unit.type === 'heading') continue
      const key = unit.headingPath.join(' > ')
      if (!seen.some((other) => other.key === key)) seen.push({ key, unit })
      if (seen.length >= 10) break
    }
    const rank = seen.findIndex(({ unit }) => isAnswer(unit, item.gold))
    if (rank === 0) hit1++
    else misses.push({ q: item.q, gold: item.gold, got: seen[0]?.unit.heading })
    if (rank >= 0 && rank < 3) hit3++
    if (rank >= 0) rr += 1 / (rank + 1)
  }
  const n = items.length
  return { n, p1: hit1 / n, p3: hit3 / n, mrr: rr / n, misses }
}

const pct = (x) => `${(100 * x).toFixed(1)}%`
const report = { hand: {}, generated: {}, qtype: {} }
console.log(`hand set: ${HAND.length} questions · generated set: ${generated.length} questions (5 unseen pages)\n`)
console.log(`${'ranker'.padEnd(26)} ${'hand P@1'.padStart(9)} ${'P@3'.padStart(7)} ${'MRR'.padStart(6)}   ${'gen P@1'.padStart(8)} ${'P@3'.padStart(7)}`)
for (const [name, ranker] of Object.entries(RANKERS)) {
  const hand = evaluate(HAND, ranker, null)
  const gen = evaluate(generated, ranker, null)
  report.hand[name] = hand
  report.generated[name] = { ...gen, misses: undefined }
  console.log(`${name.padEnd(26)} ${pct(hand.p1).padStart(9)} ${pct(hand.p3).padStart(7)} ${hand.mrr.toFixed(3).padStart(6)}   ${pct(gen.p1).padStart(8)} ${pct(gen.p3).padStart(7)}`)
}

// question type: tree vs rules on the hand labels
const qAcc = (fn) => HAND.filter((item) => fn(item.q) === item.qtype).length / HAND.length
report.qtype = { rules: qAcc(rulesQtype), tree: qAcc((q) => analyzeQuestion(q, MODEL.qtype).qtype) }
console.log(`\nquestion type accuracy (hand labels): rules ${pct(report.qtype.rules)} · tree ${pct(report.qtype.tree)}`)
const confusion = {}
for (const item of HAND) {
  const got = analyzeQuestion(item.q, MODEL.qtype).qtype
  if (got !== item.qtype) confusion[`${item.qtype}→${got}`] = (confusion[`${item.qtype}→${got}`] || 0) + 1
}
console.log('tree qtype confusions:', Object.entries(confusion).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') || 'none')

console.log('\nboosted trees, hand-set misses:')
for (const miss of report.hand['boosted trees'].misses) console.log(`  "${miss.q}"  want: ${miss.gold}  got: ${miss.got}`)
// ---------- answer or abstain: the pack as GHOST runs it
const packs = new Map([...EVAL_PAGES].map((id) => [id, createPagePack(byId.get(id), MODEL)]))
const decide = (pack, text) => {
  const found = pack.search(text)
  if (!found) return { layer: null }
  if (found.confidence >= INTERCEPT_P) return { layer: 'intercept', found }
  if (found.confidence >= FALLBACK_P) return { layer: 'fallback', found }
  return { layer: null, found }
}
const onPage = { intercept: 0, fallback: 0, none: 0, right: 0 }
for (const item of HAND) {
  const { layer, found } = decide(packs.get(item.page), item.q)
  onPage[layer || 'none']++
  if (layer && isAnswer(found.best.unit, item.gold)) onPage.right++
}
const offPage = { intercept: 0, fallback: 0, none: 0, grabbed: [] }
for (const [id, pack] of packs) {
  for (const text of OFFPAGE) {
    const { layer, found } = decide(pack, text)
    offPage[layer || 'none']++
    if (layer === 'intercept') offPage.grabbed.push(`${text} @ ${id.split('/')[1]} (p=${found.confidence.toFixed(2)})`)
  }
}
const offN = OFFPAGE.length * packs.size
console.log(`\nanswer policy (answer model: intercept p≥${INTERCEPT_P} · fallback p≥${FALLBACK_P}):`)
console.log(`  page questions  answered ${pct((onPage.intercept + onPage.fallback) / HAND.length)} (intercept ${onPage.intercept}, fallback ${onPage.fallback}) · right section when answering ${pct(onPage.right / Math.max(1, onPage.intercept + onPage.fallback))}`)
console.log(`  off-page        intercepted ${pct(offPage.intercept / offN)} · reached fallback ${pct(offPage.fallback / offN)} (only if PGP/site found nothing) of ${offN}`)
for (const line of offPage.grabbed) console.log(`    grabbed: ${line}`)
report.policy = { INTERCEPT_P, FALLBACK_P, onPage, offPage: { ...offPage, n: offN } }

// ---------- end to end: the whole engine (commands, PGP topics, site pack, page pack) on each page
const assistant = createAssistant()
registerPack(createSitePack(JSON.parse(readFileSync(join(siteDir(), 'ghost-index.json'), 'utf8'))))
function endToEnd(thresholds) {
const e2e = { ...thresholds, pageRight: 0, pageWrong: 0, pageMissed: 0, maybeRight: 0, maybeWrong: 0, optionRight: 0, optionWrong: 0, offTaken: 0, offMaybe: 0, n: 0, offN: 0, taken: [], missed: [] }
for (const id of packs.keys()) {
  registerPack(createPagePack(byId.get(id), MODEL, thresholds))
  const ctx = { host: null, page: { url: `/${id}/`, title: byId.get(id).title } }
  for (const item of HAND.filter((entry) => entry.page === id)) {
    const response = assistant.respond(item.q, ctx, {})
    e2e.n++
    const option = response.source === 'clarify' && response.actions.find((action) => /^more on /.test(action.args?.text || ''))
    if (option) {
      const heading = option.args.text.replace(/^more on /, '')
      const unit = byId.get(id).units.find((other) => other.type !== 'heading' && other.heading === heading)
      unit && isAnswer(unit, item.gold) ? e2e.optionRight++ : e2e.optionWrong++
      e2e.missed.push(`${item.q}  → clarify + "${option.label}"`)
      continue
    }
    if (!String(response.source).startsWith('page:')) {
      e2e.pageMissed++
      e2e.missed.push(`${item.q}  → ${response.source}`)
      continue
    }
    const unit = byId.get(id).units[response.actions.find((action) => action.type === 'reveal')?.args.unit]
    const right = unit && isAnswer(unit, item.gold)
    if (response.source === 'page:maybe') right ? e2e.maybeRight++ : e2e.maybeWrong++
    else right ? e2e.pageRight++ : e2e.pageWrong++
  }
  for (const text of OFFPAGE) {
    const response = assistant.respond(text, ctx, {})
    e2e.offN++
    if (response.source === 'clarify' && response.actions.some((action) => /^more on /.test(action.args?.text || ''))) {
      e2e.offOption = (e2e.offOption || 0) + 1
      e2e.taken.push(`(option) ${text} @ ${id.split('/')[1]}`)
    } else if (response.source === 'page:maybe') {
      e2e.offMaybe++
      e2e.taken.push(`(maybe) ${text} @ ${id.split('/')[1]}`)
    } else if (String(response.source).startsWith('page:')) {
      e2e.offTaken++
      e2e.taken.push(`${text} @ ${id.split('/')[1]}`)
    }
  }
  unregisterPack('page')
}
return e2e
}
console.log('\n"maybe" threshold sweep, end to end (answers right / wrong · guesses right / wrong · left · off-page answered / guessed):')
for (const maybe of [1, 0.3, 0.2, 0.1, 0.05]) {
  const r = endToEnd({ intercept: INTERCEPT_P, fallback: FALLBACK_P, maybe })
  const f = (x, n) => pct(x / n).padStart(6)
  console.log(`  maybe ${String(maybe === 1 ? 'off' : maybe).padEnd(4)} ${f(r.pageRight, r.n)} ${f(r.pageWrong, r.n)} · ${f(r.maybeRight, r.n)} ${f(r.maybeWrong, r.n)} · ${f(r.pageMissed, r.n)} · ${f(r.offTaken, r.offN)} ${f(r.offMaybe, r.offN)}`)
}
const e2e = endToEnd({ intercept: INTERCEPT_P, fallback: FALLBACK_P, maybe: MAYBE_P })
console.log(`\nend to end (whole engine on the 5 pages, shipped thresholds ${INTERCEPT_P}/${FALLBACK_P}/maybe ${MAYBE_P}):`)
console.log(`  page questions  answered: right section ${pct(e2e.pageRight / e2e.n)} · wrong ${pct(e2e.pageWrong / e2e.n)} | guessed: right ${pct(e2e.maybeRight / e2e.n)} · wrong ${pct(e2e.maybeWrong / e2e.n)} | page option in "which one?": right ${pct(e2e.optionRight / e2e.n)} · wrong ${pct(e2e.optionWrong / e2e.n)} | left to other layers ${pct(e2e.pageMissed / e2e.n)}`)
console.log(`  off-page        answered from the page ${pct(e2e.offTaken / e2e.offN)} · guessed ${pct(e2e.offMaybe / e2e.offN)} · page option ${pct((e2e.offOption || 0) / e2e.offN)} of ${e2e.offN}`)
for (const line of e2e.taken) console.log(`    taken: ${line}`)
for (const line of e2e.missed) console.log(`    left:  ${line}`)
report.endToEnd = e2e
report.qtypes = QTYPES
if (REPORT) writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`)
