// Question analysis: what kind of answer is wanted (qtype) and what it is about (terms, focus).
//
// qtype is predicted by a small decision tree (cart.js) over the binary cues below; rulesQtype()
// is the hand-written baseline it is evaluated against.
import { contentTerms, normalize, words } from '../assistant/features.js'
import { predictTree } from './cart.js'
import { concepts, withConcepts } from './synonyms.js'

export const QTYPES = ['howto', 'command', 'define', 'why', 'list', 'where', 'fact', 'yesno']

// Imperative-ish verbs that open how-to headings ("Install GDM", "Configure the system").
export const ACTION_VERBS = new Set(
  'install deploy configure config setup set run start launch use create make build add enable disable pull push query customize customise burn partition prepare generate troubleshoot fix connect mount format encrypt decrypt update upgrade download upload compile restart stop open edit change remove delete test measure choose identify check share sign verify import export backup restore write read call expose route publish register login log ssh copy clone'.split(' ')
)

const has = (text, re) => (re.test(text) ? 1 : 0)

/** Binary cues of a question, in a fixed order (the tree's features). */
export const QFEATURES = [
  ['how_do', (t) => has(t, /^(how (do|can|should|would|to)|how i\b)/)],
  ['how_other', (t) => has(t, /^how (many|much|long|big|fast|often|old)\b/)],
  ['how_is', (t) => has(t, /^how (is|are|does|did|was|were)\b/)],
  ['what', (t) => has(t, /^what\b/)],
  ['what_is', (t) => has(t, /^what('s| is| are| was| were| does .* mean)\b/)],
  ['which', (t) => has(t, /^which\b/)],
  ['why', (t) => has(t, /\bwhy\b|\breason\b|\bpurpose\b|\bpoint of\b/)],
  ['where', (t) => has(t, /^where\b|\bwhere (does|is|do)\b|\bsection\b|\bmention/)],
  ['when', (t) => has(t, /^when\b/)],
  ['who', (t) => has(t, /^who\b/)],
  ['aux_start', (t) => has(t, /^(is|are|does|do|can|could|should|will|would|did|was|has|have)\b/)],
  ['list_word', (t) => has(t, /\b(list|which ones|what are the|options|steps|requirements|checklist|examples|use cases|features|all the)\b/)],
  ['command_word', (t) => has(t, /\b(command|commands|cli|shell|terminal|script|snippet|syntax|run|type|execute|bash|code)\b/)],
  ['define_word', (t) => has(t, /\b(mean|means|meaning|definition|define|stand for|explain|tell me about|what is a|what is an)\b/)],
  ['first_verb', (t) => (ACTION_VERBS.has(words(t)[0]) ? 1 : 0)],
  ['has_verb', (t) => (words(t).some((word) => ACTION_VERBS.has(word)) ? 1 : 0)],
  ['short', (t) => (words(t).length <= 3 ? 1 : 0)],
  ['question_mark', (t) => has(t, /\?$/)],
  ['to_verb', (t) => has(t, /\bto (install|deploy|configure|set|run|start|create|enable|use|make|build|connect|mount|change|add|pull|query)\b/)],
  ['number_ask', (t) => has(t, /\b(how many|how much|what (size|port|version|number|price|cost)|which (port|version))\b/)],
  ['steps_word', (t) => has(t, /\b(step|steps|procedure|process|guide|walkthrough|instructions)\b/)]
]
export const QFEATURE_NAMES = QFEATURES.map(([name]) => name)

export const qFeatures = (text) => {
  const t = normalize(text)
  return QFEATURES.map(([, fn]) => fn(t))
}

/** Hand-written baseline. */
export function rulesQtype(text) {
  const t = normalize(text)
  if (/\bwhy\b|\breason\b/.test(t)) return 'why'
  if (/\b(command|commands|cli|snippet|syntax)\b/.test(t)) return 'command'
  if (/^where\b|\bsection\b|\bmention/.test(t)) return 'where'
  if (/^(list|which ones)|\b(steps|options|requirements|checklist|examples|use cases)\b/.test(t)) return 'list'
  if (/^how (do|can|to|should)|^(install|deploy|configure|setup|set up|run|create|enable)\b|\bto (install|deploy|configure|run|create)\b/.test(t)) return 'howto'
  if (/^what('s| is| are)\b|\bmean\b|\bexplain\b|\btell me about\b/.test(t)) return 'define'
  if (/^(is|are|does|do|can|could|should|will|did|was)\b/.test(t)) return 'yesno'
  return 'fact'
}

const FOCUS_DROP = /^(how (do|can|should|would) (i|you|we)|how to|what('s| is| are| was| were)( the| a| an)?|which( is| are)?( the)?|why (do|does|is|are|did|should)( i| you| we| the)?|where (does|is|do|are)( it| the)?|tell me about|explain|is there|are there|does it|do i need to|can i|should i)\s+/

export function analyzeQuestion(text, model = null) {
  const t = normalize(text).replace(/\?+$/, '').trim()
  const qtype = model ? model.labels[predictTree(model.tree, qFeatures(t))] : rulesQtype(t)
  const focus = t.replace(FOCUS_DROP, '').replace(/^(the|a|an)\s+/, '').trim()
  const verb = words(t).find((word) => ACTION_VERBS.has(word)) || ''
  // words: the question's own stems; terms: plus the concepts they name (synonyms.js)
  const named = concepts(t)
  return {
    text: t,
    searchText: withConcepts(t),
    qtype,
    focus,
    focusTerms: contentTerms(withConcepts(focus)),
    terms: contentTerms(withConcepts(t)),
    words: contentTerms(t),
    concepts: named,
    verb
  }
}
