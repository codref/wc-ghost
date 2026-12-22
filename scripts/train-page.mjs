// Trains the page-reading models from the built site and writes src/lib/page/model.json:
//   qtype  CART tree over question cues (labels from the question templates)
//   rank   gradient-boosted trees over (question, passage) features
// Usage: node scripts/train-page.mjs --site <hugo output dir>
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { mulberry32 } from '../src/lib/assistant/features.js'
import { trainGBDT, trainTree, featureUse } from '../src/lib/page/cart.js'
import { QFEATURE_NAMES, QTYPES, analyzeQuestion, qFeatures } from '../src/lib/page/question.js'
import { ANSWER_FEATURES, FEATURE_NAMES, answerFeatures, pairFeatures, questionContext } from '../src/lib/page/rank.js'
import { createPagePack } from '../src/lib/page/pagePack.js'
import { trainingPairs } from '../src/lib/assistant/registry.js'
import { EVAL_PAGES, generateQuestions, isAnswer, loadPages, siteDir } from './page-common.mjs'

// Chosen with scripts/tune-page.mjs (validation: the 51 hand questions): shallow subsampled trees, synonym
// swaps in the generated questions, and no "style" features (they let the trees learn how generated
// questions are built instead of what answers them).
export const PARAMS = {
  trees: 300, depth: 2, lr: 0.05, minLeaf: 30, subsample: 0.8, colsample: 0.7, qDepth: 7, qMinLeaf: 3, seeds: 3, negatives: 40,
  body: 0, swap: 0.4, drop: ['heading_level', 'section_size', 'pos', 'leaf_len'], answer: true
}

/** Training rows for the ranker: every positive passage, the hardest negatives and a few random ones. */
export function rankRows(pages, questions, qtypeModel, rand, negatives = PARAMS.negatives) {
  const byId = new Map(pages.map((page) => [page.id, page]))
  const X = []
  const y = []
  const w = []
  for (const item of questions) {
    const page = byId.get(item.page)
    const q = analyzeQuestion(item.q, qtypeModel)
    const ctx = questionContext(page, page.index, q)
    const rows = page.units.map((unit) => ({ unit, label: isAnswer(unit, item.gold) ? 1 : 0, s: ctx.unitScores.get(unit.i) || 0 }))
    const pos = rows.filter((row) => row.label)
    if (!pos.length) continue
    const neg = rows.filter((row) => !row.label).sort((a, b) => b.s - a.s)
    const hard = neg.slice(0, Math.floor(negatives * 0.7))
    const rest = neg.slice(hard.length).sort(() => rand() - 0.5).slice(0, negatives - hard.length)
    const chosen = [...hard, ...rest]
    for (const row of pos) {
      X.push(pairFeatures(q, row.unit, page, ctx))
      y.push(1)
      w.push(1 / pos.length)
    }
    for (const row of chosen) {
      X.push(pairFeatures(q, row.unit, page, ctx))
      y.push(0)
      w.push(1 / chosen.length)
    }
  }
  return { X, y, w }
}

export function trainAll(pages, params = PARAMS) {
  const train = pages.filter((page) => !EVAL_PAGES.has(page.id))
  const questions = []
  for (let seed = 1; seed <= params.seeds; seed++) for (const page of train) questions.push(...generateQuestions(page, seed * 7919 + page.units.length, { body: params.body, swap: params.swap }))

  // question type: the tree learns the templates' labels from the cues
  const qX = questions.map((item) => qFeatures(item.q))
  const qY = questions.map((item) => QTYPES.indexOf(item.qtype))
  const qtype = { labels: QTYPES, features: QFEATURE_NAMES, tree: trainTree(qX, qY, { nClasses: QTYPES.length, maxDepth: params.qDepth, minLeaf: params.qMinLeaf }) }

  // the ranker reads the rule-based qtype: it generalizes better to real questions than the tree (see docs/page-eval.json)
  const { X, y, w } = rankRows(pages, questions, null, mulberry32(42))
  // dropped features are held constant, so no tree can split on them
  const dropped = (params.drop || []).map((name) => FEATURE_NAMES.indexOf(name)).filter((i) => i >= 0)
  for (const row of X) for (const i of dropped) row[i] = 0
  const rank = {
    features: FEATURE_NAMES,
    ...(dropped.length ? { dropped: params.drop } : {}),
    ...trainGBDT(X, y, { trees: params.trees, depth: params.depth, lr: params.lr, minLeaf: params.minLeaf, subsample: params.subsample, colsample: params.colsample, w })
  }
  if (params.answer === false) return { qtype, rank, stats: { pages: train.length, questions: questions.length, rows: X.length } }

  // answer or abstain: is the top passage right? Positives and the "wrong passage" negatives come from
  // the page's own questions; "not about this page" negatives from other pages' questions and from the
  // PGP assistant's training phrases (the questions the page pack must leave to the PGP topics).
  const rand = mulberry32(7)
  const pgp = trainingPairs().map(([text]) => text).sort(() => rand() - 0.5)
  const aX = []
  const aY = []
  let pgpAt = 0
  for (const page of train) {
    const pack = createPagePack(page, { rank })
    const own = questions.filter((item) => item.page === page.id).sort(() => rand() - 0.5).slice(0, 50)
    const foreign = questions.filter((item) => item.page !== page.id).sort(() => rand() - 0.5).slice(0, 40)
    const asked = [
      ...own.map((item) => [item.q, item.gold]),
      ...foreign.map((item) => [item.q, null]),
      ...pgp.slice(pgpAt, (pgpAt += 30)).map((text) => [text, null])
    ]
    for (const [text, gold] of asked) {
      const found = pack.search(text)
      if (!found) continue
      aX.push(answerFeatures(found))
      aY.push(gold && isAnswer(found.best.unit, gold) ? 1 : 0)
    }
  }
  const answer = { features: ANSWER_FEATURES, ...trainGBDT(aX, aY, { trees: 80, depth: 3, lr: 0.1, minLeaf: 15 }) }
  return { qtype, rank, answer, stats: { pages: train.length, questions: questions.length, rows: X.length, answerRows: aX.length, answerPos: aY.filter(Boolean).length } }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const started = Date.now()
  const pages = loadPages(siteDir())
  const { qtype, rank, answer, stats } = trainAll(pages)
  const at = process.argv.indexOf('--out')
  const out = at > 0 ? process.argv[at + 1] : fileURLToPath(new URL('../src/lib/page/model.json', import.meta.url))
  writeFileSync(out, JSON.stringify({ version: 1, qtype, rank, answer }))
  const use = featureUse(rank, FEATURE_NAMES.length)
  console.log(`trained on ${stats.pages} pages, ${stats.questions} generated questions, ${stats.rows} rows in ${((Date.now() - started) / 1000).toFixed(1)}s`)
  console.log(`answer model: ${stats.answerRows} rows, ${stats.answerPos} positive`)
  console.log('most used ranking features:', FEATURE_NAMES.map((name, i) => [name, use[i]]).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, n]) => `${name}(${n})`).join(' '))
  console.log(`wrote ${out}`)
}
