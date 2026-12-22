// Decision trees, small and dependency-free.
//   trainTree()     CART classification tree (Gini), for the question type
//   trainGBDT()     gradient-boosted regression trees with logistic loss, for passage ranking
// Trees serialize to plain arrays: [feature, threshold, left, right] for splits, [value] for leaves,
// so a model is a few KB of JSON and prediction is a handful of comparisons.

// ---------------------------------------------------------------- shared split search

/** Row indices sorted by each feature, computed once per training run. */
const presort = (X) => X[0].map((_, f) => X.map((_, i) => i).sort((a, b) => X[a][f] - X[b][f]))

/**
 * Best split of `rows` on any feature, scanning the presorted orders (O(features × all rows)).
 * gain(leftStats, rightStats) → higher is better.
 */
function bestSplit(X, rows, sorted, makeStats, addRow, gain, minLeaf) {
  const inNode = new Uint8Array(X.length)
  for (const r of rows) inNode[r] = 1
  let best = null
  for (let f = 0; f < sorted.length; f++) {
    const order = sorted[f].filter((r) => inNode[r])
    const left = makeStats()
    const right = makeStats()
    for (const r of order) addRow(right, r, 1)
    for (let k = 0; k < order.length - 1; k++) {
      const r = order[k]
      addRow(left, r, 1)
      addRow(right, r, -1)
      const v = X[r][f]
      const next = X[order[k + 1]][f]
      if (v === next || k + 1 < minLeaf || order.length - k - 1 < minLeaf) continue
      const g = gain(left, right)
      if (!best || g > best.gain) best = { f, t: (v + next) / 2, gain: g }
    }
  }
  return best
}

const isLeaf = (node) => node.length === 1

export function predictTree(tree, x) {
  let node = tree
  while (!isLeaf(node)) node = x[node[0]] <= node[1] ? node[2] : node[3]
  return node[0]
}

// ---------------------------------------------------------------- CART classifier

export function trainTree(X, y, { nClasses, maxDepth = 6, minLeaf = 3 } = {}) {
  const sorted = presort(X)
  const counts = (rows) => {
    const c = new Array(nClasses).fill(0)
    for (const r of rows) c[y[r]]++
    return c
  }
  const gini = (c, n) => (n ? 1 - c.reduce((sum, k) => sum + (k / n) ** 2, 0) : 0)
  const majority = (c) => c.indexOf(Math.max(...c))

  const grow = (rows, depth) => {
    const c = counts(rows)
    if (depth >= maxDepth || rows.length < 2 * minLeaf || c.filter(Boolean).length === 1) return [majority(c)]
    const parent = gini(c, rows.length)
    const split = bestSplit(
      X, rows, sorted,
      () => ({ c: new Array(nClasses).fill(0), n: 0 }),
      (s, r, sign) => { s.c[y[r]] += sign; s.n += sign },
      (l, r) => parent - (l.n * gini(l.c, l.n) + r.n * gini(r.c, r.n)) / (l.n + r.n),
      minLeaf
    )
    if (!split || split.gain <= 1e-6) return [majority(c)]
    const left = rows.filter((r) => X[r][split.f] <= split.t)
    const right = rows.filter((r) => X[r][split.f] > split.t)
    return [split.f, split.t, grow(left, depth + 1), grow(right, depth + 1)]
  }
  return grow(X.map((_, i) => i), 0)
}

// ---------------------------------------------------------------- gradient boosting (logistic)

const sigmoid = (z) => 1 / (1 + Math.exp(-z))

/** Per-feature bin edges (at most `maxBins` distinct values, quantiles beyond that). */
function binEdges(X, maxBins) {
  return X[0].map((_, f) => {
    const values = [...new Set(X.map((row) => row[f]))].sort((a, b) => a - b)
    if (values.length <= maxBins) return values
    const out = []
    for (let k = 1; k <= maxBins; k++) out.push(values[Math.min(values.length - 1, Math.floor((k * values.length) / maxBins) - 1)])
    return [...new Set(out)]
  })
}

const binOf = (edges, v) => {
  let lo = 0
  let hi = edges.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (edges[mid] >= v) hi = mid
    else lo = mid + 1
  }
  return lo
}

/** A threshold strictly between two bin edges, short enough for JSON. */
const cut = (a, b) => {
  const mid = (a + b) / 2
  const short = Number(mid.toFixed(4))
  return short >= a && short < b ? short : mid
}

/**
 * Histogram gradient boosting, logistic loss.
 * @param {number[][]} X  rows of features
 * @param {number[]} y    0/1 labels
 * @param {object} opts   w: row weights · subsample / colsample: fraction of rows / features per tree
 */
export function trainGBDT(X, y, { trees = 120, depth = 3, lr = 0.1, minLeaf = 8, w = null, subsample = 1, colsample = 1, lambda = 1, maxBins = 64, seed = 1 } = {}) {
  const n = X.length
  const nFeatures = X[0].length
  const edges = binEdges(X, maxBins)
  const bins = edges.map((e, f) => Uint8Array.from(X, (row) => binOf(e, row[f])))
  const weight = w || new Array(n).fill(1)
  const pos = y.reduce((sum, label, i) => sum + label * weight[i], 0)
  const total = weight.reduce((a, b) => a + b, 0)
  const base = Math.log((pos + 1) / (total - pos + 1))
  const F = new Float64Array(n).fill(base)
  const g = new Float64Array(n)
  const h = new Float64Array(n)
  const model = { base, trees: [] }
  let state = seed >>> 0 || 1
  const rand = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296)

  const leafValue = (rows) => {
    let G = 0
    let H = 0
    for (const r of rows) {
      G += g[r]
      H += h[r]
    }
    return G / (H + lambda)
  }

  for (let m = 0; m < trees; m++) {
    for (let i = 0; i < n; i++) {
      const p = sigmoid(F[i])
      g[i] = (y[i] - p) * weight[i] // negative gradient
      h[i] = Math.max(p * (1 - p), 1e-6) * weight[i]
    }
    const rows0 = []
    for (let i = 0; i < n; i++) if (subsample >= 1 || rand() < subsample) rows0.push(i)
    const features = []
    for (let f = 0; f < nFeatures; f++) if (colsample >= 1 || rand() < colsample) features.push(f)
    if (!features.length) features.push(Math.floor(rand() * nFeatures))

    const grow = (rows, d) => {
      if (d >= depth || rows.length < 2 * minLeaf) return [leafValue(rows)]
      let best = null
      for (const f of features) {
        const nb = edges[f].length
        if (nb < 2) continue
        const G = new Float64Array(nb)
        const H = new Float64Array(nb)
        const C = new Uint32Array(nb)
        const col = bins[f]
        for (const r of rows) {
          const b = col[r]
          G[b] += g[r]
          H[b] += h[r]
          C[b]++
        }
        let GT = 0
        let HT = 0
        for (let b = 0; b < nb; b++) {
          GT += G[b]
          HT += H[b]
        }
        let GL = 0
        let HL = 0
        let CL = 0
        for (let b = 0; b < nb - 1; b++) {
          GL += G[b]
          HL += H[b]
          CL += C[b]
          if (CL < minLeaf || rows.length - CL < minLeaf || !C[b]) continue
          const GR = GT - GL
          const HR = HT - HL
          const gain = (GL * GL) / (HL + lambda) + (GR * GR) / (HR + lambda) - (GT * GT) / (HT + lambda)
          if (!best || gain > best.gain) best = { f, b, gain }
        }
      }
      if (!best || best.gain <= 1e-9) return [leafValue(rows)]
      // next non-empty edge above b, so the threshold separates exactly the rows the histogram split
      const col = bins[best.f]
      let next = Infinity
      for (const r of rows) if (col[r] > best.b && col[r] < next) next = col[r]
      const t = cut(edges[best.f][best.b], edges[best.f][next])
      const left = rows.filter((r) => col[r] <= best.b)
      const right = rows.filter((r) => col[r] > best.b)
      return [best.f, t, grow(left, d + 1), grow(right, d + 1)]
    }
    const tree = grow(rows0, 0)
    roundLeaves(tree)
    model.trees.push(tree)
    for (let i = 0; i < n; i++) F[i] += lr * predictTree(tree, X[i])
  }
  model.lr = lr
  return model
}

function roundLeaves(node) {
  if (isLeaf(node)) node[0] = Number(node[0].toFixed(4))
  else {
    roundLeaves(node[2])
    roundLeaves(node[3])
  }
}

/** Raw margin; sigmoid() of it is the probability that the passage answers the question. */
export function predictGBDT(model, x) {
  let z = model.base
  for (const tree of model.trees) z += model.lr * predictTree(tree, x)
  return z
}

export const probability = sigmoid

/** How often each feature is used in a split (a cheap importance measure for reports). */
export function featureUse(model, nFeatures) {
  const counts = new Array(nFeatures).fill(0)
  const walk = (node) => {
    if (isLeaf(node)) return
    counts[node[0]]++
    walk(node[2])
    walk(node[3])
  }
  for (const tree of model.trees || [model.tree]) walk(tree)
  return counts
}
