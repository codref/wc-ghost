// The original GHOST router (before the intent registry), kept ONLY as the evaluation baseline
// for scripts/eval-assistant.mjs. Not imported by the app: ordered situation regexes (first match
// wins) and hand-weighted keyword scoring over topics.
import { TOPICS } from './knowledge.js'
import { normalize, navigationRequest, SITUATIONS } from './intents.js'
import { parseCommand } from './commands.js'

const hasPhrase = (text, phrase) => {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(text)
}

/** Score every topic; returns [{ topic, score }] sorted descending (score > 0 only). */
export function scoreTopics(text) {
  const results = []
  for (const topic of TOPICS) {
    let score = 0
    for (const [phrase, weight] of topic.keywords) if (hasPhrase(text, phrase)) score += weight
    for (const pattern of topic.patterns) if (pattern.test(text)) score += 6
    if (score > 0) results.push({ topic, score })
  }
  return results.sort((a, b) => b.score - a.score)
}


/** Returns the `source` id the legacy engine would have reported for a non-command input. */
export function legacySource(raw, ctx) {
  const text = normalize(raw)
  const nav = navigationRequest(text)
  if (nav) return `situation:${nav.id}`
  const scored = scoreTopics(text)
  const strongTopic = scored[0] && scored[0].score >= 8 && /^(what|why|how does|explain|define|tell me about|difference)/.test(text)
  if (!strongTopic) {
    for (const situation of SITUATIONS) {
      if (!situation.test(text)) continue
      const response = situation.respond(text, { ...ctx, raw })
      if (response) return `situation:${situation.id}`
    }
  }
  if (scored.length && scored[0].score >= 3) return `topic:${scored[0].topic.id}`
  return 'fallback'
}

/** Full legacy pipeline (smalltalk and commands included), returning only the `source`. */
export function legacyRespondSource(raw, ctx) {
  const text = String(raw || '').trim()
  if (/^(hi|hello|hey|yo|ciao|good (morning|evening|afternoon)|sup)\b[\s!.]*$/i.test(text)) return 'greeting'
  if (/^(thanks|thank you|thx|ty|cheers|great|ok|okay|cool)\b[\s!.]*$/i.test(text)) return 'smalltalk'
  const parsed = parseCommand(text)
  if (parsed) return `command:${parsed.cmd.verbs[0]}`
  return legacySource(text, ctx)
}
