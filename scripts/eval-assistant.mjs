#!/usr/bin/env node
// Evaluates GHOST's intent routing end-to-end on the held-out corpus and writes docs/ghost-eval.json.
//
//   node scripts/eval-assistant.mjs            evaluate the shipped configuration + ablations
//   node scripts/eval-assistant.mjs --tune     also grid-search blend weights/thresholds on the dev split
//
// Sets: paraphrase (hand-written, unseen), typo (paraphrase + 1 synthetic typo), oos (out of scope,
// must fall back), legacy (the original unit-test routing cases). Every set is split dev/test by a hash
// of the text; tuning only ever looks at dev, the report quotes test (and all).
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { createAssistant } from '../src/lib/assistant/engine.js'
import { DEFAULT_PARAMS } from '../src/lib/assistant/nlu.js'
import { INTENT_BY_ID } from '../src/lib/assistant/registry.js'
import { loadModel } from '../src/lib/assistant/classifier.js'
import { fnv1a, normalize } from '../src/lib/assistant/features.js'
import { legacyRespondSource } from '../src/lib/assistant/legacy.js'
import { addTypos } from '../src/lib/assistant/corpus/noise.js'
import { EVAL_CTX } from '../src/lib/assistant/corpus/fixtures.js'
import { TRAIN } from '../src/lib/assistant/corpus/train.js'
import { PARAMS as TRAIN_PARAMS, buildModel } from './train-assistant.mjs'

const root = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url))
const TUNE = process.argv.includes('--tune')

// ---------------------------------------------------------------- data
const base = readFileSync(root('src/lib/assistant/corpus/eval.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line))
const typo = base.filter((item) => item.set === 'paraphrase').map((item, index) => ({ ...item, text: addTypos(item.text, 7 + index), set: 'typo' }))
const items = [...base, ...typo].map((item) => ({ ...item, split: fnv1a(item.text) % 2 ? 'test' : 'dev' }))
const dialogues = JSON.parse(readFileSync(root('src/lib/assistant/corpus/dialogues.json'), 'utf8'))

// leakage guard: no held-out sentence may appear in training
const trained = new Set(Object.values(TRAIN).flat().map(normalize))
const leaked = base.filter((item) => item.set !== 'legacy' && trained.has(normalize(item.text)))
if (leaked.length) {
  console.error('held-out sentences found in training data:', leaked.map((item) => item.text))
  process.exit(1)
}

// ---------------------------------------------------------------- systems
const noAugModel = loadModel(buildModel({ ...TRAIN_PARAMS, augment: false }).model)
const NO_PRIORS = { priorView: 1, priorQuestion: 1, priorRelated: 1 }
const NO_SPELL = { spell: false }
const NO_MASK = { mask: false }
const SYSTEMS = {
  legacy: { label: 'Legacy cascade (regex order + keyword weights)', legacy: true },
  keywords: { label: 'Keywords + regex boost only', params: { wClf: 0, wLex: 0, wBoost: 0.6, wKw: 0.4 } },
  bm25: { label: 'BM25 + fuzzy expansion only', params: { wClf: 0, wLex: 1, wBoost: 0, wKw: 0 } },
  classifierNoAug: { label: 'Classifier only, no typo augmentation', params: { wClf: 1, wLex: 0, wBoost: 0, wKw: 0 }, model: noAugModel },
  classifier: { label: 'Classifier only', params: { wClf: 1, wLex: 0, wBoost: 0, wKw: 0 } },
  combinedNoSpell: { label: 'Combined, no spelling correction', params: NO_SPELL },
  combinedNoMask: { label: 'Combined, no entity masking', params: NO_MASK },
  combinedNoPriors: { label: 'Combined, no context priors', params: NO_PRIORS },
  combined: { label: 'Combined (shipped)', params: {}, shipped: true }
}

const titleToId = new Map(Object.values(INTENT_BY_ID).map((intent) => [intent.title, intent.id]))

function run(system, params, list) {
  if (system.legacy) return list.map((item) => ({ item, source: legacyRespondSource(item.text, EVAL_CTX), options: [] }))
  const { respond } = createAssistant({ params, model: system.model })
  return list.map((item) => {
    const res = respond(item.text, EVAL_CTX)
    return { item, source: res.source, options: res.source === 'clarify' ? res.actions.map((action) => titleToId.get(action.label)) : [] }
  })
}

// Utility of one outcome, from the user's side: a right answer is worth 1; a clarifying question
// that contains the right answer costs one click (0.7); "didn't get it" with suggestions is a soft
// miss (0.2); a confidently wrong answer is the worst outcome (0). Out-of-scope input must fall back.
const UTILITY = { correct: 1, clarifyHit: 0.7, fallback: 0.2, clarifyMiss: 0.1, wrong: 0 }

function outcome({ item, source, options }) {
  if (source === item.expect) return 'correct'
  if (source === 'clarify') return options.includes(item.expect) ? 'clarifyHit' : 'clarifyMiss'
  if (source === 'fallback') return 'fallback'
  return 'wrong'
}

function score(results) {
  const out = { n: results.length, correct: 0, clarifyHit: 0, clarifyMiss: 0, fallback: 0, wrong: 0 }
  let utility = 0
  for (const result of results) {
    const kind = outcome(result)
    out[kind]++
    utility += result.item.expect === 'fallback' ? (kind === 'correct' ? 1 : 0) : UTILITY[kind]
  }
  out.accuracy = out.correct / (out.n || 1)
  out.useful = (out.correct + out.clarifyHit) / (out.n || 1)
  out.utility = utility / (out.n || 1)
  return out
}

const objective = (results) => score(results).utility

function bySet(results) {
  const sets = {}
  for (const name of ['paraphrase', 'typo', 'oos', 'legacy']) sets[name] = score(results.filter((r) => r.item.set === name))
  sets.inScope = score(results.filter((r) => r.item.set !== 'oos'))
  sets.all = score(results)
  return sets
}

// ---------------------------------------------------------------- tuning
const dev = items.filter((item) => item.split === 'dev')
const test = items.filter((item) => item.split === 'test')
const THRESHOLDS = []
for (const runAt of [0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5]) for (const margin of [0, 0.04, 0.08, 0.12]) for (const clarifyRatio of [0.6, 0.8]) for (const minCoverage of [0, 0.25, 0.4]) THRESHOLDS.push({ run: runAt, margin, clarify: +(runAt * clarifyRatio).toFixed(3), sure: Math.max(runAt + 0.2, 0.55), minCoverage })

function tuneThresholds(system, params) {
  let best = null
  for (const th of THRESHOLDS) {
    const value = objective(run(system, { ...params, ...th }, dev))
    if (!best || value > best.value + 1e-9) best = { value, th }
  }
  return best.th
}

let shippedParams = { ...DEFAULT_PARAMS }
if (TUNE) {
  console.log('tuning blend weights on dev…')
  let best = null
  for (const wClf of [0.35, 0.45, 0.55, 0.65]) {
    for (const wLex of [0.15, 0.25, 0.35]) {
      for (const wBoost of [0.1, 0.2, 0.3]) {
        for (const wKw of [0, 0.1, 0.2]) {
          const params = { ...DEFAULT_PARAMS, wClf, wLex, wBoost, wKw }
          const value = objective(run(SYSTEMS.combined, params, dev))
          if (!best || value > best.value + 1e-9) best = { value, params }
        }
      }
    }
  }
  const th = tuneThresholds(SYSTEMS.combined, best.params)
  shippedParams = { ...best.params, ...th }
  console.log('best params (paste into DEFAULT_PARAMS in nlu.js):', JSON.stringify(shippedParams))
}

// ---------------------------------------------------------------- report
const report = { generated: 'scripts/eval-assistant.mjs', sizes: {}, counts: {}, systems: {}, confusions: [], dialogues: [], latency: {} }
for (const set of ['paraphrase', 'typo', 'oos', 'legacy']) {
  report.counts[set] = { dev: dev.filter((i) => i.set === set).length, test: test.filter((i) => i.set === set).length }
}
report.counts.training = Object.values(TRAIN).flat().length
report.counts.intents = Object.keys(INTENT_BY_ID).length

for (const [key, system] of Object.entries(SYSTEMS)) {
  const params = system.shipped ? shippedParams : system.legacy ? {} : { ...DEFAULT_PARAMS, ...system.params, ...tuneThresholds(system, { ...DEFAULT_PARAMS, ...system.params }) }
  const testResults = run(system, params, test)
  const allResults = run(system, params, items)
  report.systems[key] = { label: system.label, params, test: bySet(testResults), all: bySet(allResults) }
  if (system.shipped) {
    const pairs = new Map()
    for (const { item, source } of allResults) {
      if (source === item.expect) continue
      const k = `${item.expect} → ${source}`
      pairs.set(k, (pairs.get(k) || 0) + 1)
    }
    report.confusions = [...pairs].sort((a, b) => b[1] - a[1]).slice(0, 15)
    report.errors = allResults.filter((r) => r.source !== r.item.expect).map((r) => ({ set: r.item.set, text: r.item.text, expect: r.item.expect, got: r.source }))
  }
}

// seed variance: retrain the classifier with other seeds; legacy/keywords/bm25 are deterministic
const SEEDS = Number(process.argv[process.argv.indexOf('--seeds') + 1]) || (process.argv.includes('--seeds') ? 5 : 0)
if (SEEDS) {
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
  const std = (xs) => Math.sqrt(mean(xs.map((x) => (x - mean(xs)) ** 2)))
  const acc = {}
  for (let seed = 1; seed <= SEEDS; seed++) {
    const models = { aug: loadModel(buildModel({ ...TRAIN_PARAMS, seed }).model), noAug: loadModel(buildModel({ ...TRAIN_PARAMS, seed, augment: false }).model) }
    for (const [key, system] of Object.entries(SYSTEMS)) {
      if (system.legacy || !(report.systems[key].params.wClf > 0)) continue
      const sets = bySet(run({ ...system, model: key === 'classifierNoAug' ? models.noAug : models.aug }, report.systems[key].params, test))
      for (const set of ['paraphrase', 'typo', 'oos', 'all']) (acc[key] ||= {})[set] = [...(acc[key]?.[set] || []), sets[set].accuracy]
      ;(acc[key].utility ||= []).push(sets.all.utility)
    }
  }
  report.seedVariance = { seeds: SEEDS, split: 'test', systems: Object.fromEntries(Object.entries(acc).map(([key, sets]) => [key, Object.fromEntries(Object.entries(sets).map(([set, xs]) => [set, { mean: +mean(xs).toFixed(4), std: +std(xs).toFixed(4) }]))])) }
}

// dialogues
const { respond } = createAssistant({ params: shippedParams })
for (const dialogue of dialogues) {
  let state = {}
  const turns = []
  for (const turn of dialogue.turns) {
    const res = respond(turn.say, EVAL_CTX, state)
    state = res.state
    let ok = res.source === turn.expect
    if (ok && turn.run) {
      ok = res.run?.type === turn.run.type || res.actions?.[0]?.type === turn.run.type
      if (ok && turn.run.recipient) {
        const target = EVAL_CTX.entries.find((e) => e.name.toLowerCase() === turn.run.recipient)
        const blob = JSON.stringify([res.run, res.actions?.[0]])
        ok = blob.includes(target.id)
      }
    }
    if (ok && turn.pending === false) ok = !res.state.pending
    turns.push({ say: turn.say, expect: turn.expect, got: res.source, ok })
  }
  report.dialogues.push({ name: dialogue.name, ok: turns.every((turn) => turn.ok), turns })
}

// latency (shipped, warm)
const texts = items.map((item) => item.text)
for (const text of texts) respond(text, EVAL_CTX)
const times = texts.map((text) => {
  const start = process.hrtime.bigint()
  respond(text, EVAL_CTX)
  return Number(process.hrtime.bigint() - start) / 1e6
}).sort((a, b) => a - b)
report.latency = { p50ms: +times[Math.floor(times.length * 0.5)].toFixed(3), p95ms: +times[Math.floor(times.length * 0.95)].toFixed(3), maxms: +times.at(-1).toFixed(3), runtime: `node ${process.version}` }

const modelPath = root('src/lib/assistant/model.json')
const modelJson = readFileSync(modelPath)
const model = JSON.parse(modelJson)
report.sizes = { modelBytes: statSync(modelPath).size, modelGzipBytes: gzipSync(modelJson).length, featureRows: model.rows, dim: model.dim, labels: model.labels.length }
report.params = shippedParams

writeFileSync(root('docs/ghost-eval.json'), `${JSON.stringify(report, null, 2)}\n`)

// console summary
const pct = (x) => `${(x * 100).toFixed(1)}%`.padStart(6)
console.log(`\n${'system'.padEnd(46)} ${['para', 'typo', 'oos', 'legacy', 'all', 'useful', 'util'].map((h) => h.padStart(6)).join(' ')}   (test split, accuracy)`)
for (const { label, test: s } of Object.values(report.systems)) {
  console.log(`${label.padEnd(46)} ${pct(s.paraphrase.accuracy)} ${pct(s.typo.accuracy)} ${pct(s.oos.accuracy)} ${pct(s.legacy.accuracy)} ${pct(s.all.accuracy)} ${pct(s.all.useful)} ${pct(s.all.utility)}`)
}
if (report.seedVariance) {
  console.log(`\nclassifier seed variance over ${report.seedVariance.seeds} seeds (test split, mean ± std):`)
  for (const [key, sets] of Object.entries(report.seedVariance.systems)) {
    console.log(`${SYSTEMS[key].label.padEnd(46)} ${['paraphrase', 'typo', 'oos', 'all', 'utility'].map((set) => `${(sets[set].mean * 100).toFixed(1)}±${(sets[set].std * 100).toFixed(1)}`.padStart(10)).join(' ')}`)
  }
}
console.log('\ntop confusions (shipped, all splits):')
for (const [pair, count] of report.confusions.slice(0, 10)) console.log(`  ${String(count).padStart(3)}  ${pair}`)
console.log(`\ndialogues: ${report.dialogues.filter((d) => d.ok).length}/${report.dialogues.length} pass`)
for (const d of report.dialogues.filter((d) => !d.ok)) console.log(`  ✗ ${d.name}: ${d.turns.map((t) => `${t.say} → ${t.got}${t.ok ? '' : ` (want ${t.expect})`}`).join(' | ')}`)
console.log(`latency p50 ${report.latency.p50ms} ms, p95 ${report.latency.p95ms} ms; model ${(report.sizes.modelGzipBytes / 1024).toFixed(0)} KB gzipped`)
