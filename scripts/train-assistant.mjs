#!/usr/bin/env node
// Trains GHOST's intent classifier (fastText-style: hashed n-gram embeddings → mean → softmax)
// and writes src/lib/assistant/model.json. Deterministic: same corpus + params → same bytes.
//
//   node scripts/train-assistant.mjs [--no-augment] [--dim 16] [--epochs 40] [--out path]
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { BUCKETS, FEATURIZER_VERSION, featureIds, fnv1a, maskEntities, mulberry32, normalize } from '../src/lib/assistant/features.js'
import { LABELS, trainingPairs } from '../src/lib/assistant/registry.js'
import { addTypos } from '../src/lib/assistant/corpus/noise.js'

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index > -1 ? args[index + 1] : fallback
}

export const PARAMS = {
  dim: Number(opt('dim', 16)),
  epochs: Number(opt('epochs', 40)),
  lr: Number(opt('lr', 0.5)),
  seed: 42,
  augment: !args.includes('--no-augment'),
  buckets: BUCKETS
}
const OUT = opt('out', fileURLToPath(new URL('../src/lib/assistant/model.json', import.meta.url)))

/** Identifies corpus + featurizer + hyperparameters; the test suite checks the shipped model against it. */
export function corpusHash(pairs = trainingPairs(), params = PARAMS) {
  const { dim, epochs, lr, seed, augment, buckets } = params
  return fnv1a(JSON.stringify({ pairs, FEATURIZER_VERSION, dim, epochs, lr, seed, augment, buckets })).toString(16).padStart(8, '0')
}

function train(pairs, params) {
  const { dim, epochs, lr, seed, augment } = params
  const rand = mulberry32(seed)
  const L = LABELS.length
  const labelIndex = Object.fromEntries(LABELS.map((label, index) => [label, index]))

  // samples: original + one typo variant each (augmentation)
  const samples = []
  pairs.forEach(([text, label], index) => {
    const norm = maskEntities(normalize(text))
    samples.push({ ids: featureIds(norm), y: labelIndex[label] })
    if (augment) {
      const noisy = addTypos(norm, 1000 + index)
      if (noisy !== norm) samples.push({ ids: featureIds(noisy), y: labelIndex[label] })
    }
  })

  const E = new Map() // bucket → Float32Array(dim), lazily initialised (only touched buckets exist)
  const row = (id) => {
    let value = E.get(id)
    if (!value) {
      value = new Float32Array(dim)
      for (let d = 0; d < dim; d++) value[d] = (rand() * 2 - 1) / dim
      E.set(id, value)
    }
    return value
  }
  for (const sample of samples) for (const id of sample.ids) row(id)

  const W = new Float32Array(L * dim) // output layer starts at zero (as fastText)
  const bias = new Float32Array(L)
  const h = new Float32Array(dim)
  const p = new Float32Array(L)
  const dh = new Float32Array(dim)
  const order = samples.map((_, index) => index)
  const total = epochs * samples.length
  let step = 0
  let lossSum = 0

  for (let epoch = 0; epoch < epochs; epoch++) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    lossSum = 0
    for (const index of order) {
      const { ids, y } = samples[index]
      const rate = lr * (1 - step++ / total)
      h.fill(0)
      for (const id of ids) {
        const e = E.get(id)
        for (let d = 0; d < dim; d++) h[d] += e[d]
      }
      for (let d = 0; d < dim; d++) h[d] /= ids.length
      let max = -Infinity
      for (let c = 0; c < L; c++) {
        let z = bias[c]
        for (let d = 0; d < dim; d++) z += W[c * dim + d] * h[d]
        p[c] = z
        if (z > max) max = z
      }
      let sum = 0
      for (let c = 0; c < L; c++) sum += p[c] = Math.exp(p[c] - max)
      for (let c = 0; c < L; c++) p[c] /= sum
      lossSum -= Math.log(p[y] + 1e-12)
      dh.fill(0)
      for (let c = 0; c < L; c++) {
        const g = p[c] - (c === y ? 1 : 0)
        for (let d = 0; d < dim; d++) {
          dh[d] += g * W[c * dim + d]
          W[c * dim + d] -= rate * g * h[d]
        }
        bias[c] -= rate * g
      }
      for (const id of ids) {
        const e = E.get(id)
        for (let d = 0; d < dim; d++) e[d] -= (rate * dh[d]) / ids.length
      }
    }
  }
  return { E, W, bias, loss: lossSum / samples.length, samples: samples.length }
}

const b64 = (typed) => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64')

function quantize({ E, W, bias }, params) {
  const ids = [...E.keys()].sort((a, b) => a - b)
  const q = new Int8Array(ids.length * params.dim)
  const scales = new Float32Array(ids.length)
  ids.forEach((id, r) => {
    const e = E.get(id)
    let max = 0
    for (const value of e) max = Math.max(max, Math.abs(value))
    const scale = max / 127 || 1
    scales[r] = scale
    for (let d = 0; d < params.dim; d++) q[r * params.dim + d] = Math.round(e[d] / scale)
  })
  return {
    rows: ids.length,
    ids: b64(Uint16Array.from(ids)),
    scales: b64(scales),
    E: b64(q),
    W: b64(W),
    bias: b64(bias)
  }
}

export function buildModel(params = PARAMS, pairs = trainingPairs()) {
  const trained = train(pairs, params)
  return {
    model: {
      version: 1,
      featurizer: FEATURIZER_VERSION,
      corpusHash: corpusHash(pairs, params),
      buckets: params.buckets,
      dim: params.dim,
      labels: LABELS,
      ...quantize(trained, params)
    },
    stats: { loss: trained.loss, samples: trained.samples, pairs: pairs.length }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const started = Date.now()
  const { model, stats } = buildModel()
  const json = JSON.stringify(model)
  writeFileSync(OUT, `${json}\n`)
  console.log(
    `trained ${LABELS.length} labels on ${stats.pairs} examples (${stats.samples} samples with augmentation=${PARAMS.augment}), ` +
      `final loss ${stats.loss.toFixed(4)}, ${model.rows} feature rows × ${model.dim} dims, ` +
      `${(json.length / 1024).toFixed(1)} KB, hash ${model.corpusHash}, ${Date.now() - started} ms → ${OUT}`
  )
}
