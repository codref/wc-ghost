// Okapi BM25 over intents (one document per intent = all its examples + title), with
// typo-tolerant query expansion: a query term missing from the vocabulary is mapped to the
// closest vocabulary terms by character-trigram Jaccard similarity.
import { contentTerms, maskEntities, normalize, trigrams } from './features.js'

const K1 = 1.2
const B = 0.75
const FUZZY_MIN = 0.45

const jaccard = (a, b) => {
  let inter = 0
  for (const gram of a) if (b.has(gram)) inter++
  return inter / (a.size + b.size - inter || 1)
}

export function buildIndex(intents) {
  const docs = intents.map((intent) => {
    const terms = contentTerms(maskEntities(normalize([intent.title, ...intent.examples].join(' . '))))
    const tf = new Map()
    for (const term of terms) tf.set(term, (tf.get(term) || 0) + 1)
    return { id: intent.id, tf, length: terms.length }
  })
  const df = new Map()
  for (const doc of docs) for (const term of doc.tf.keys()) df.set(term, (df.get(term) || 0) + 1)
  const avgdl = docs.reduce((sum, doc) => sum + doc.length, 0) / (docs.length || 1)
  const idf = new Map([...df].map(([term, count]) => [term, Math.log(1 + (docs.length - count + 0.5) / (count + 0.5))]))
  const vocab = [...df.keys()].map((term) => [term, trigrams(term)])
  return { docs, idf, avgdl, vocab }
}

/** Expands each query term to [vocabTerm, weight] pairs (exact = 1, fuzzy = similarity). */
export function expandQuery(index, terms) {
  const out = new Map()
  for (const term of terms) {
    if (index.idf.has(term)) {
      out.set(term, Math.max(out.get(term) || 0, 1))
      continue
    }
    if (term.length < 4) continue
    const grams = trigrams(term)
    let best = null
    let bestSim = 0
    for (const [candidate, candidateGrams] of index.vocab) {
      const sim = jaccard(grams, candidateGrams)
      if (sim > bestSim) {
        best = candidate
        bestSim = sim
      }
    }
    if (best && bestSim >= FUZZY_MIN) out.set(best, Math.max(out.get(best) || 0, bestSim))
  }
  return out
}

/** Map intentId → raw BM25 score (only > 0). */
export function bm25(index, text) {
  const query = expandQuery(index, contentTerms(text))
  const scores = new Map()
  for (const doc of index.docs) {
    let score = 0
    for (const [term, weight] of query) {
      const tf = doc.tf.get(term)
      if (!tf) continue
      score += weight * index.idf.get(term) * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * doc.length) / index.avgdl)))
    }
    if (score > 0) scores.set(doc.id, score)
  }
  return scores
}
