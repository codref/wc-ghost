// Domain spelling correction (Norvig-style, but against GHOST's own vocabulary only).
// Words not in the vocabulary are replaced by the most frequent vocabulary word within
// Damerau-Levenshtein distance 1 (2 for words of 8+ letters). Used for SCORING only: handlers
// still see what the user typed, so names and emails are never "corrected" away.
import { words } from './features.js'

/** Optimal string alignment distance with early exit above `max`. */
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  const prev2 = new Array(b.length + 1).fill(0)
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  let prevPrev = prev2
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let value = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, prevPrev[j - 2] + 1)
      cur[j] = value
      if (value < rowMin) rowMin = value
    }
    if (rowMin > max) return max + 1
    prevPrev = prev
    prev = cur
  }
  return prev[b.length]
}

export function buildVocabulary(texts) {
  const freq = new Map()
  for (const text of texts) for (const word of words(text)) if (!/[@\d]/.test(word)) freq.set(word, (freq.get(word) || 0) + 1)
  const byLength = new Map()
  for (const word of freq.keys()) {
    if (!byLength.has(word.length)) byLength.set(word.length, [])
    byLength.get(word.length).push(word)
  }
  return { freq, byLength }
}

export function correctWord(vocab, word) {
  if (word.length < 4 || vocab.freq.has(word) || /[@\d.]/.test(word)) return word
  const max = word.length >= 8 ? 2 : 1
  let best = word
  let bestDistance = max + 1
  let bestFreq = 0
  for (let length = word.length - max; length <= word.length + max; length++) {
    for (const candidate of vocab.byLength.get(length) || []) {
      const distance = editDistance(word, candidate, max)
      if (distance > max) continue
      const freq = vocab.freq.get(candidate)
      if (distance < bestDistance || (distance === bestDistance && freq > bestFreq)) {
        best = candidate
        bestDistance = distance
        bestFreq = freq
      }
    }
  }
  return best
}

/** Corrects a normalized text word by word (keeps punctuation-free spacing). */
export function correct(vocab, text) {
  return words(text).map((word) => correctWord(vocab, word)).join(' ')
}
