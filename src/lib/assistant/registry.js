// Intent registry: every natural-language capability GHOST has, in one list.
// An intent = id + training examples (corpus/train.js) + optional high-precision regex boost
// + a handler. The engine ranks intents by similarity and runs the best handler that accepts.
import { TOPICS } from './knowledge.js'
import { SITUATIONS } from './intents.js'
import { TRAIN } from './corpus/train.js'

// Views where an intent is especially likely (context prior).
const VIEW_AFFINITY = {
  encrypt: ['topic:app-encrypt', 'situation:write-to', 'topic:pgp-encrypt-self', 'topic:sec-links', 'topic:app-password-encrypt', 'topic:pgp-share-password', 'situation:no-key-recipient'],
  decrypt: ['topic:app-decrypt', 'situation:received-message', 'topic:pgp-subkeys', 'topic:pgp-symmetric'],
  sign: ['topic:app-sign', 'situation:prove-authorship', 'topic:pgp-signature-types'],
  verify: ['topic:app-verify', 'situation:check-authorship', 'topic:pgp-trust'],
  keyring: ['topic:app-keyring', 'topic:app-backup', 'situation:received-key', 'topic:app-default-identity', 'topic:app-shared-secrets'],
  generate: ['topic:app-generate', 'topic:pgp-algorithms', 'topic:pgp-passphrase', 'topic:pgp-expiry']
}

// Button / suggestion labels for situations (typing one routes straight back to the intent).
const SITUATION_TITLES = {
  'write-to': 'I want to send a secret message',
  'received-message': 'I received an encrypted message',
  'received-key': 'Someone sent me their public key',
  'new-user': 'I\'m new: help me get started',
  'prove-authorship': 'I want to sign something',
  'check-authorship': 'Check who signed something',
  'move-keys': 'Move my keys to another device',
  'lost-key': 'My keys disappeared',
  'no-key-recipient': 'Encrypt without keys (password)'
}

const hasPhrase = (text, phrase) => {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(text)
}

const topicIntent = (topic) => ({
  id: `topic:${topic.id}`,
  kind: 'topic',
  topic,
  title: topic.title,
  examples: TRAIN[`topic:${topic.id}`] || [],
  boost: (text) => topic.patterns.some((pattern) => pattern.test(text)),
  // legacy hand-weighted keywords, kept as one lexical signal among others
  keywords: (text) => topic.keywords.reduce((sum, [phrase, weight]) => sum + (hasPhrase(text, phrase) ? weight : 0), 0),
  handle: () => ({ topic })
})

const situationIntent = (situation) => ({
  id: `situation:${situation.id}`,
  kind: 'situation',
  title: SITUATION_TITLES[situation.id] || situation.id,
  examples: TRAIN[`situation:${situation.id}`] || [],
  boost: situation.test,
  keywords: () => 0,
  slots: situation.slots || {},
  fill: situation.fill,
  handle: (text, ctx) => situation.respond(text, ctx)
})

export const INTENTS = [...TOPICS.map(topicIntent), ...SITUATIONS.map(situationIntent)]
export const INTENT_BY_ID = Object.fromEntries(INTENTS.map((intent) => [intent.id, intent]))

/** Labels the classifier learns: every intent plus the out-of-scope class. */
export const LABELS = [...INTENTS.map((intent) => intent.id), 'none']

/** Training pairs [text, label]. */
export const trainingPairs = () => LABELS.flatMap((label) => (TRAIN[label] || []).map((text) => [text, label]))

export const viewAffinity = (view, id) => Boolean(VIEW_AFFINITY[view]?.includes(id))
