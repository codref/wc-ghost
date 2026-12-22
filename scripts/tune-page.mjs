// Hyperparameter and training-data sweep for the passage ranker.
// Validation: the 51 hand questions (corpus/eval.json). The fresh set (eval-fresh.json) is NOT read here:
// it is the final test, scored once by eval-page.mjs on the chosen setting.
// Usage: node scripts/tune-page.mjs --site <hugo output dir>
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { analyzeQuestion } from '../src/lib/page/question.js'
import { rankUnits } from '../src/lib/page/rank.js'
import { EVAL_PAGES, generateQuestions, isAnswer, loadPages, siteDir } from './page-common.mjs'
import { PARAMS, trainAll } from './train-page.mjs'

const HAND = JSON.parse(readFileSync(fileURLToPath(new URL('../src/lib/page/corpus/eval.json', import.meta.url)), 'utf8'))
const pages = loadPages(siteDir())
const byId = new Map(pages.map((page) => [page.id, page]))
const generated = pages.filter((page) => EVAL_PAGES.has(page.id)).flatMap((page) => generateQuestions(page, 4242))

function score(items, model) {
  let p1 = 0
  let rr = 0
  for (const item of items) {
    const page = byId.get(item.page)
    const seen = []
    for (const { unit } of rankUnits(page, page.index, analyzeQuestion(item.q), model)) {
      if (unit.type === 'heading') continue
      const key = unit.headingPath.join(' > ')
      if (!seen.some((other) => other.key === key)) seen.push({ key, unit })
      if (seen.length >= 10) break
    }
    const rank = seen.findIndex(({ unit }) => isAnswer(unit, item.gold))
    if (rank === 0) p1++
    if (rank >= 0) rr += 1 / (rank + 1)
  }
  return { p1: p1 / items.length, mrr: rr / items.length }
}

const DATA = { 'headings': { body: 0, swap: 0 }, '+body': { body: 2, swap: 0 }, '+swap': { body: 0, swap: 0.4 }, '+body+swap': { body: 2, swap: 0.4 }, '+body3+swap': { body: 3, swap: 0.4 } }
const MODELS = {
  'd3 150t lr.1': { depth: 3, trees: 150, lr: 0.1, minLeaf: 10 },
  'd2 300t lr.05 sub': { depth: 2, trees: 300, lr: 0.05, minLeaf: 30, subsample: 0.8, colsample: 0.7 },
  'd4 200t lr.05 sub': { depth: 4, trees: 200, lr: 0.05, minLeaf: 40, subsample: 0.8, colsample: 0.7 }
}
const DROPS = { all: [], 'no style': ['heading_level', 'section_size', 'pos', 'leaf_len'] }

const pct = (x) => `${(100 * x).toFixed(1)}%`
const rows = []
console.log(`${'data'.padEnd(13)} ${'model'.padEnd(19)} ${'features'.padEnd(9)} ${'val P@1'.padStart(8)} ${'val MRR'.padStart(8)} ${'gen P@1'.padStart(8)}`)
for (const [dataName, data] of Object.entries(DATA)) {
  for (const [modelName, model] of Object.entries(MODELS)) {
    for (const [dropName, drop] of Object.entries(DROPS)) {
      const { rank } = trainAll(pages, { ...PARAMS, ...data, ...model, drop, answer: false })
      const val = score(HAND, rank)
      const gen = score(generated, rank)
      rows.push({ dataName, modelName, dropName, val, gen })
      console.log(`${dataName.padEnd(13)} ${modelName.padEnd(19)} ${dropName.padEnd(9)} ${pct(val.p1).padStart(8)} ${val.mrr.toFixed(3).padStart(8)} ${pct(gen.p1).padStart(8)}`)
    }
  }
}
const best = rows.sort((a, b) => b.val.mrr - a.val.mrr || b.val.p1 - a.val.p1)[0]
console.log(`\nbest on validation (MRR): ${best.dataName} · ${best.modelName} · ${best.dropName}`)
