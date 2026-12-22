// Runtime side of the learned intent classifier. Loads the quantized model produced by
// scripts/train-assistant.mjs and scores text: sparse hashed features → mean embedding → softmax.
import MODEL from './model.json' with { type: 'json' }
import { featureIds, featurize, fnv1a } from './features.js'

const bytes = (base64) => Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0))

/** Decodes a model object into typed arrays. Exported so tools can load alternative models. */
export function loadModel(model) {
  const ids = new Uint16Array(bytes(model.ids).buffer)
  const scales = new Float32Array(bytes(model.scales).buffer)
  const q = new Int8Array(bytes(model.E).buffer)
  const rowOf = new Map()
  ids.forEach((id, r) => rowOf.set(id, r))
  return {
    dim: model.dim,
    buckets: model.buckets,
    labels: model.labels,
    corpusHash: model.corpusHash,
    rowOf,
    scales,
    q,
    W: new Float32Array(bytes(model.W).buffer),
    bias: new Float32Array(bytes(model.bias).buffer)
  }
}

let shipped = null
export const defaultModel = () => (shipped ||= loadModel(MODEL))

function hidden(model, ids) {
  const h = new Float32Array(model.dim)
  // Unknown buckets are zero vectors that still count in the mean (as in training they did not exist,
  // so an input full of unseen n-grams gets a weak, flat prediction: the behaviour we want).
  for (const id of ids) {
    const r = model.rowOf.get(id)
    if (r === undefined) continue
    const scale = model.scales[r]
    for (let d = 0; d < model.dim; d++) h[d] += model.q[r * model.dim + d] * scale
  }
  if (ids.length) for (let d = 0; d < model.dim; d++) h[d] /= ids.length
  return h
}

function logits(model, h) {
  const L = model.labels.length
  const z = new Float32Array(L)
  for (let c = 0; c < L; c++) {
    let value = model.bias[c]
    for (let d = 0; d < model.dim; d++) value += model.W[c * model.dim + d] * h[d]
    z[c] = value
  }
  return z
}

/** Map label → probability for a normalized text. */
export function classify(text, model = defaultModel()) {
  const z = logits(model, hidden(model, featureIds(text, model.buckets)))
  const max = Math.max(...z)
  let sum = 0
  const e = z.map((value) => {
    const out = Math.exp(value - max)
    sum += out
    return out
  })
  return new Map(model.labels.map((label, c) => [label, e[c] / sum]))
}

/**
 * Explains a decision: the features that pushed `label` up the most (logit contribution of each
 * feature's embedding through the output row of that label). For the `why` debug command and the paper.
 */
export function explain(text, label, model = defaultModel(), top = 6) {
  const c = model.labels.indexOf(label)
  if (c < 0) return []
  const features = featurize(text)
  const n = new Set(features.map((feature) => fnv1a(feature) % model.buckets)).size || 1
  return features
    .map((feature) => {
      const r = model.rowOf.get(fnv1a(feature) % model.buckets)
      if (r === undefined) return [feature, 0]
      let value = 0
      for (let d = 0; d < model.dim; d++) value += model.W[c * model.dim + d] * model.q[r * model.dim + d] * model.scales[r]
      return [feature, value / n]
    })
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
}
