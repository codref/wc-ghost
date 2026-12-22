// Shared text featurizer. Used by the browser at runtime AND by scripts/train-assistant.mjs at
// build time: any change here changes the model, so bump FEATURIZER_VERSION and retrain.

export const FEATURIZER_VERSION = 2
export const BUCKETS = 1 << 15

const SYNONYMS = [
  [/\bmsg\b/g, 'message'],
  [/\bmsgs\b/g, 'messages'],
  [/\bpubkey\b/g, 'public key'],
  [/\bprivkey\b/g, 'private key'],
  [/\bseckey\b/g, 'secret key'],
  [/\bpwd\b|\bpass\b/g, 'passphrase'],
  [/\be-?mail\b/g, 'email'],
  [/\bsig\b/g, 'signature'],
  [/\bcrypt\b/g, 'encrypt'],
  [/\bpgp key\b/g, 'key'],
  [/\bkey ?pair\b/g, 'key pair'],
  [/\bu\b/g, 'you'],
  [/\bpls\b|\bplease\b/g, ''],
  [/\bwanna\b/g, 'want to'],
  [/\bgonna\b/g, 'going to']
]

/** Lowercase, strip punctuation (keeping @ . ' - + ?), expand a few abbreviations. */
export function normalize(input) {
  let value = ` ${String(input || '').toLowerCase()} `
  value = value.replace(/[’']/g, "'").replace(/[^\p{L}\p{N}@.'\-+\s?]/gu, ' ')
  for (const [pattern, replacement] of SYNONYMS) value = value.replace(pattern, replacement)
  return value.replace(/\s+/g, ' ').trim()
}

/** Words of a normalized text: letters/digits only, apostrophes folded ("don't" → "dont"). */
export const words = (text) =>
  String(text)
    .replace(/'/g, '')
    .split(/[^\p{L}\p{N}@.]+/u)
    .map((word) => word.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean)

const SUFFIXES = ['ations', 'ation', 'ings', 'ing', 'ions', 'ion', 'ies', 'ed', 'es', 'ly', 's']

/** Tiny suffix-stripping stemmer: one suffix, then a trailing "e". Consistent, not linguistic. */
export function stem(word) {
  if (word.length <= 3 || /[@.\d]/.test(word)) return word
  let out = word
  for (const suffix of SUFFIXES) {
    if (out.endsWith(suffix) && out.length - suffix.length >= 3) {
      out = suffix === 'ies' ? `${out.slice(0, -3)}y` : out.slice(0, -suffix.length)
      break
    }
  }
  if (out.endsWith('ss')) return out
  if (out.endsWith('e') && out.length > 3) out = out.slice(0, -1)
  return out
}

export const STOPWORDS = new Set(
  'a an the i me my we our you your it its is are am was were be been do does did to of in on at for with and or but so if this that these those there here can could should would will shall may might must have has had just how what when where which who whom why about from by as into than then too very also any some all not no yes please hi hey ok okay'.split(' ')
)

/** Stemmed content words, for BM25. */
export const contentTerms = (text) => words(text).filter((word) => !STOPWORDS.has(word)).map(stem)

/**
 * Feature strings for the classifier:
 *   w:<stem>          every stemmed word (stopwords kept: "my key" vs "their key" matters)
 *   b:<stem>_<stem>   adjacent word pairs
 *   c:<ngram>         character 3- and 4-grams of each raw word with boundary marks (typo tolerance)
 */
export function featurize(text) {
  const raw = words(text)
  const stems = raw.map(stem)
  const out = new Set()
  for (const value of stems) out.add(`w:${value}`)
  for (let i = 1; i < stems.length; i++) out.add(`b:${stems[i - 1]}_${stems[i]}`)
  for (const word of raw) {
    if (word.length < 3 || /[@\d]/.test(word)) continue
    const padded = `<${word}>`
    for (let n = 3; n <= 4; n++) for (let i = 0; i + n <= padded.length; i++) out.add(`c:${padded.slice(i, i + n)}`)
  }
  return [...out]
}

/** 32-bit FNV-1a. */
export function fnv1a(value) {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Unique hashed feature ids of a (normalized) text. */
export function featureIds(text, buckets = BUCKETS) {
  return [...new Set(featurize(text).map((feature) => fnv1a(feature) % buckets))]
}

/** Character trigrams of a whole string, for fuzzy similarity. */
export function trigrams(text) {
  const padded = `  ${text} `
  const out = new Set()
  for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3))
  return out
}

/** Deterministic PRNG (mulberry32), used by the trainer and for template variants. */
export function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------- entity masking ----------
// Names, emails and key ids carry no intent; leaving them in teaches the classifier that "erin"
// means "write-to". Training and runtime both replace them with placeholder words.
export const TRAIN_NAMES = new Set(['alice', 'bob', 'carol', 'dave', 'erin', 'frank', 'grace', 'heidi', 'ivan', 'judy'])
const EMAIL_RE = /[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}/gi
const HEX_RE = /\b0x[0-9a-f]{8,40}\b|\b[0-9a-f]{16}\b|\b[0-9a-f]{40}\b/gi

/** @param {Set<string>} names lowercase name words to mask (besides emails and key ids) */
export function maskEntities(text, names = TRAIN_NAMES) {
  return String(text)
    .replace(EMAIL_RE, 'someone')
    .replace(HEX_RE, 'somekey')
    .split(' ')
    .map((word) => (names.has(word) ? 'someone' : word))
    .join(' ')
}
