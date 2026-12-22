// Intent ranking: blends four signals per intent, multiplies by context priors, then decides
// between "run", "ask which one" and "didn't get it".
//
//   s(i) = (wClf·P(i|text) + wLex·L(i) + wBoost·R(i) + wKw·K(i)) × prior(i | ctx, state)
//
//   P  classifier probability (classifier.js)          L  BM25 squashed to [0,1): x / (x + kLex)
//   R  1 if the intent's high-precision regex fires     K  legacy keyword score squashed: x / (x + kKw)
import { bm25, buildIndex } from './bm25.js'
import { classify, defaultModel } from './classifier.js'
import { INTENTS, INTENT_BY_ID, viewAffinity } from './registry.js'
import { buildVocabulary, correct } from './spell.js'
import { TRAIN_NAMES, contentTerms, maskEntities, normalize, words } from './features.js'
import { TOPICS } from './knowledge.js'

export const DEFAULT_PARAMS = {
  // tuned on the dev split by `node scripts/eval-assistant.mjs --tune` (utility objective)
  wClf: 0.35,
  wLex: 0.35,
  wBoost: 0.1,
  wKw: 0.2,
  kLex: 6,
  kKw: 6,
  run: 0.25, // top score needed to answer directly
  sure: 0.55, // above this, answer even if the runner-up is close
  margin: 0.08, // ...and lead over the runner-up, else clarify
  clarify: 0.2, // both candidates need at least this to be offered
  minCoverage: 0.25, // share of content words that must be domain vocabulary, else "out of scope"
  priorView: 1.1,
  priorQuestion: 1.15,
  priorRelated: 1.1,
  spell: true, // correct typos against the domain vocabulary before scoring
  mask: true // replace names/emails/key ids with placeholders before scoring
}

const QUESTION = /^(what|why|how does|how do .* work|explain|define|tell me about|difference|is there)\b/

let lexIndex = null
const index = () => (lexIndex ||= buildIndex(INTENTS))
let vocabulary = null
const vocab = () =>
  (vocabulary ||= buildVocabulary(
    [...INTENTS.flatMap((intent) => [intent.title, ...intent.examples]), ...TOPICS.flatMap((topic) => topic.keywords.map(([phrase]) => phrase))].map(
      (text) => maskEntities(normalize(text))
    )
  ))

/** Name words from the keyring that are safe to mask (not domain words such as "key"). */
function namesOf(entries = []) {
  const names = new Set(TRAIN_NAMES)
  for (const entry of entries) {
    for (const word of words(String(entry.name || '').toLowerCase())) {
      if (word.length >= 2 && (TRAIN_NAMES.has(word) || !vocab().freq.has(word))) names.add(word)
    }
  }
  return names
}

/** The text the scorers see: entities masked, then typo-corrected against the domain vocabulary. */
export function scoringText(text, params = DEFAULT_PARAMS, entries = []) {
  let out = params.mask === false ? text : maskEntities(text, namesOf(entries))
  if (params.spell !== false) out = correct(vocab(), out)
  return out
}

/**
 * @returns {Array<{id, score, parts}>} every intent with score > 0, plus 'none', sorted descending.
 */
export function rank(text, ctx = {}, state = {}, params = DEFAULT_PARAMS, model = defaultModel()) {
  const p = { ...DEFAULT_PARAMS, ...params }
  const fixed = scoringText(text, p, ctx.entries)
  const probs = p.wClf ? classify(fixed, model) : new Map()
  const lex = p.wLex ? bm25(index(), fixed) : new Map()
  const question = QUESTION.test(text)
  const lastTopic = state.lastTopic ? INTENT_BY_ID[`topic:${state.lastTopic}`]?.topic : null
  const out = []
  for (const intent of INTENTS) {
    const P = probs.get(intent.id) || 0
    const lexRaw = lex.get(intent.id) || 0
    const L = lexRaw / (lexRaw + p.kLex)
    const R = p.wBoost && (intent.boost(text) || intent.boost(fixed)) ? 1 : 0
    const kwRaw = p.wKw ? Math.max(intent.keywords(text), intent.keywords(fixed)) : 0
    const K = kwRaw / (kwRaw + p.kKw)
    let score = p.wClf * P + p.wLex * L + p.wBoost * R + p.wKw * K
    if (!score) continue
    let prior = 1
    if (viewAffinity(ctx.view, intent.id)) prior *= p.priorView
    if (question && intent.kind === 'topic') prior *= p.priorQuestion
    if (lastTopic?.related?.includes(intent.topic?.id)) prior *= p.priorRelated
    score *= prior
    out.push({ id: intent.id, score, parts: { P, L, R, K, prior } })
  }
  const none = p.wClf * (probs.get('none') || 0)
  out.push({ id: 'none', score: none, parts: { P: probs.get('none') || 0 } })
  out.sort((a, b) => b.score - a.score)
  // domain coverage: how much of the input is vocabulary GHOST has ever seen
  const terms = contentTerms(fixed)
  out.coverage = terms.length ? terms.filter((term) => index().idf.has(term)).length / terms.length : 1
  return out
}

/**
 * Turn a ranking into a decision.
 * @returns {{kind:'run', ranked} | {kind:'clarify', options:[a,b]} | {kind:'none', alternatives}}
 */
export function decide(ranked, params = DEFAULT_PARAMS) {
  const p = { ...DEFAULT_PARAMS, ...params }
  const real = ranked.filter((item) => item.id !== 'none')
  const top = ranked[0]
  if (!top || top.id === 'none' || real[0].score < p.clarify || ranked.coverage < p.minCoverage) return { kind: 'none', alternatives: real.slice(0, 3) }
  const [first, second] = real
  if (first.score >= p.sure || (first.score >= p.run && (!second || first.score - second.score >= p.margin))) return { kind: 'run', ranked: real }
  if (second && second.score >= p.clarify && first.score - second.score < p.margin) return { kind: 'clarify', options: [first, second], ranked: real }
  if (first.score >= p.run) return { kind: 'run', ranked: real }
  return { kind: 'none', alternatives: real.slice(0, 3) }
}
