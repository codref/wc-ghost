// Passage ranking for page questions.
//   indexPage(page)               BM25 over passages and over whole sections
//   pairFeatures(q, unit, ctx)    the signals the trees see for one (question, passage) pair
//   rankRules(...)                hand-weighted baseline
//   rankTrees(...)                gradient-boosted trees (model.json, trained by scripts/train-page.mjs)
import { bm25, buildIndex, expandQuery } from '../assistant/bm25.js'
import { normalize } from '../assistant/features.js'
import { withConcepts } from './synonyms.js'
import { predictGBDT, probability } from './cart.js'
import { ACTION_VERBS, QTYPES } from './question.js'

const DEFINITION = (focus) => new RegExp(`\\b${focus}\\b[^.]{0,40}\\b(is|are|was|means|stands for|refers to)\\b`, 'i')
const CAUSAL = /\b(because|since|so that|in order to|the reason|that's why|therefore|otherwise|which means|this is why|due to)\b/i
const NUMBER = /\b\d+([.,]\d+)?\s*(gb|mb|tb|kb|ms|s|seconds|minutes|hours|%|cores?|threads?|port)?\b/i
const IMPERATIVE = /^(run|use|install|add|set|edit|open|create|enable|start|type|go|check|copy|change|make|generate|restart|remove|mount|download|select|choose|configure)\b/i

export function indexPage(page) {
  const c = withConcepts
  const units = buildIndex(page.units.map((unit) => ({ id: unit.i, title: unit.type === 'heading' ? c(unit.text) : '', examples: [c(unit.text)] })))
  const sections = buildIndex(
    page.sections.map((s) => ({ id: s.i, title: c(s.path.join(' . ')), examples: s.units.map((i) => c(page.units[i].text)) }))
  )
  return { units, sections }
}

const overlap = (a, b) => {
  if (!a.length) return 0
  const set = new Set(b)
  return a.filter((term) => set.has(term)).length / a.length
}

/** Smallest word window holding the most distinct query terms, mapped to (0,1]: 1 = adjacent. */
function proximity(terms, unitTerms) {
  const wanted = new Set(terms)
  const hits = unitTerms.map((term, i) => (wanted.has(term) ? [term, i] : null)).filter(Boolean)
  const distinct = new Set(hits.map(([term]) => term)).size
  if (distinct < 2) return distinct ? 0.3 : 0
  let best = Infinity
  for (let a = 0; a < hits.length; a++) {
    const seen = new Set()
    for (let b = a; b < hits.length; b++) {
      seen.add(hits[b][0])
      if (seen.size === distinct) {
        best = Math.min(best, hits[b][1] - hits[a][1] + 1)
        break
      }
    }
  }
  return distinct / best
}

/** Per-question scores shared by every pair (computed once). */
export function questionContext(page, index, q) {
  const text = q.searchText || normalize(q.text)
  const unitScores = bm25(index.units, text)
  const sectionScores = bm25(index.sections, text)
  const maxUnit = Math.max(1e-9, ...unitScores.values())
  const maxSection = Math.max(1e-9, ...sectionScores.values())
  const expanded = [...expandQuery(index.units, q.terms).keys()]
  const bestLeaf = Math.max(0, ...page.units.map((unit) => overlap(unit.leafTerms, q.terms)))
  return { unitScores, sectionScores, maxUnit, maxSection, expanded, bestLeaf, coverage: q.terms.length ? expanded.length / q.terms.length : 0 }
}

export const FEATURE_NAMES = [
  'bm25_unit', 'bm25_unit_rel', 'bm25_section_rel', 'section_is_best', 'head_overlap', 'head_focus_overlap',
  'unit_overlap', 'proximity', 'type_heading', 'type_para', 'type_item', 'type_code', 'type_quote',
  'first_in_section', 'pos', 'log_len', 'definition', 'causal', 'number', 'imperative', 'verb_in_unit', 'verb_in_head',
  'code_term', 'prev_score_rel', 'next_is_code', 'section_size', 'heading_level',
  ...QTYPES.map((type) => `q_${type}`),
  'q_x_code', 'q_x_item', 'q_x_def', 'q_x_why', 'page_coverage',
  'leaf_coverage', 'leaf_exact', 'leaf_len', 'leaf_best'
]

export function pairFeatures(q, unit, page, ctx) {
  const raw = ctx.unitScores.get(unit.i) || 0
  const sectionRaw = ctx.sectionScores.get(unit.section) || 0
  const prev = page.units[unit.i - 1]
  const next = page.units[unit.i + 1]
  const focus = q.focusTerms.length ? q.focusTerms : q.terms
  const focusWord = (q.focus || '').split(' ').filter((word) => word.length > 2).slice(-1)[0] || ''
  const type = unit.type
  const isCode = type === 'code' ? 1 : 0
  const isItem = type === 'item' ? 1 : 0
  const def = focusWord && DEFINITION(focusWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(unit.text) ? 1 : 0
  const causal = CAUSAL.test(unit.text) ? 1 : 0
  const qt = QTYPES.map((t) => (q.qtype === t ? 1 : 0))
  const section = page.sections[unit.section]
  const leafCoverage = overlap(unit.leafTerms, q.terms)
  return [
    raw,
    raw / ctx.maxUnit,
    sectionRaw / ctx.maxSection,
    sectionRaw === ctx.maxSection ? 1 : 0,
    overlap(q.terms, unit.headTerms),
    overlap(focus, unit.headTerms),
    overlap(q.terms, unit.terms),
    proximity(q.terms, unit.terms),
    type === 'heading' ? 1 : 0,
    type === 'para' ? 1 : 0,
    isItem,
    isCode,
    type === 'quote' ? 1 : 0,
    unit.first ? 1 : 0,
    unit.pos,
    Math.log1p(unit.terms.length),
    def,
    causal,
    NUMBER.test(unit.text) ? 1 : 0,
    IMPERATIVE.test(unit.text) ? 1 : 0,
    q.verb && unit.text.toLowerCase().includes(q.verb) ? 1 : 0,
    q.verb && unit.headingPath.join(' ').toLowerCase().includes(q.verb) ? 1 : 0,
    isCode && q.terms.some((term) => term.length > 2 && unit.text.toLowerCase().includes(term)) ? 1 : 0,
    prev ? (ctx.unitScores.get(prev.i) || 0) / ctx.maxUnit : 0,
    next?.type === 'code' ? 1 : 0,
    Math.log1p(section.units.length),
    section.level || 1,
    ...qt,
    (q.qtype === 'command' || q.qtype === 'howto') && isCode ? 1 : 0,
    q.qtype === 'list' && isItem ? 1 : 0,
    q.qtype === 'define' ? def : 0,
    q.qtype === 'why' ? causal : 0,
    ctx.coverage,
    leafCoverage,
    leafCoverage === 1 && overlap(focus, unit.leafTerms) === 1 ? 1 : 0,
    unit.leafTerms.length,
    leafCoverage > 0 && leafCoverage >= ctx.bestLeaf ? 1 : 0
  ]
}

/** Hand-weighted baseline: BM25 plus a few obvious bonuses. */
export const scoreRules = (q, unit, page, ctx) => rulesFrom(pairFeatures(q, unit, page, ctx))

function rulesFrom(f) {
  const at = (name) => f[FEATURE_NAMES.indexOf(name)]
  return (
    at('bm25_unit_rel') +
    0.6 * at('bm25_section_rel') +
    0.5 * at('head_overlap') +
    0.4 * at('q_x_code') +
    0.3 * at('q_x_def') +
    0.3 * at('q_x_why') +
    0.2 * at('q_x_item') -
    0.3 * at('type_heading')
  )
}

/** @returns [{ unit, score }] best first */
export function rankUnits(page, index, q, model = null) {
  const ctx = questionContext(page, index, q)
  const scored = page.units.map((unit) => {
    if (model) {
      const z = predictGBDT(model, pairFeatures(q, unit, page, ctx))
      return { unit, score: probability(z) }
    }
    return { unit, score: scoreRules(q, unit, page, ctx) }
  })
  scored.sort((a, b) => b.score - a.score)
  scored.coverage = ctx.coverage
  scored.ctx = ctx
  return scored
}

/**
 * Signals for the answer-or-abstain decision. Unlike pairFeatures these are absolute (not relative to
 * the page's best match): the ranker always finds a "best" passage, these say whether it is any good.
 */
export const ANSWER_FEATURES = [
  'raw_bm25', 'raw_section_bm25', 'known', 'n_terms', 'p_best', 'p_margin', 'leaf_coverage', 'best_leaf',
  'expanded_coverage', 'unit_hits', 'explicit_page', 'qtype_howto', 'qtype_define', 'qtype_fact', 'pgp_share'
]

export function answerFeatures(found) {
  const { q, best, others, known, ranked } = found
  const ctx = ranked.ctx
  const unit = best.unit
  const terms = new Set([...unit.terms, ...unit.headTerms])
  return [
    ctx.unitScores.get(unit.i) || 0,
    ctx.sectionScores.get(unit.section) || 0,
    known,
    q.terms.length,
    best.score,
    best.score - (others[0]?.score || 0),
    overlap(unit.leafTerms, q.terms),
    ctx.bestLeaf,
    ctx.coverage,
    q.terms.length ? q.terms.filter((term) => terms.has(term)).length / q.terms.length : 0,
    found.explicit ? 1 : 0,
    q.qtype === 'howto' || q.qtype === 'command' ? 1 : 0,
    q.qtype === 'define' ? 1 : 0,
    q.qtype === 'fact' ? 1 : 0,
    found.pgpShare || 0
  ]
}

export { ACTION_VERBS }
