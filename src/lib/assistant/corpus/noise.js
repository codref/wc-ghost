// Deterministic keyboard-typo generator: used to augment training data and to build the
// synthetic "typo" evaluation set. Same seed → same typos.
import { mulberry32 } from '../features.js'

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const NEIGHBORS = {}
ROWS.forEach((row, r) => {
  ;[...row].forEach((ch, c) => {
    const near = [row[c - 1], row[c + 1], ROWS[r - 1]?.[c], ROWS[r + 1]?.[c]].filter(Boolean)
    NEIGHBORS[ch] = near
  })
})

function typoWord(word, rand) {
  const i = 1 + Math.floor(rand() * (word.length - 2)) // keep first letter (people rarely miss it)
  const op = Math.floor(rand() * 4)
  if (op === 0) return word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2) // swap
  if (op === 1) return word.slice(0, i) + word.slice(i + 1) // drop
  if (op === 2) return word.slice(0, i) + word[i] + word.slice(i) // double
  const near = NEIGHBORS[word[i]] || [word[i]]
  return word.slice(0, i) + near[Math.floor(rand() * near.length)] + word.slice(i + 1) // fat finger
}

/** Introduce `count` typos into words of 4+ letters. */
export function addTypos(text, seed, count = 1) {
  const rand = mulberry32(seed)
  const parts = text.split(' ')
  const candidates = parts.map((word, index) => [word, index]).filter(([word]) => /^[a-z]{4,}$/.test(word))
  for (let n = 0; n < count && candidates.length; n++) {
    const pick = Math.floor(rand() * candidates.length)
    const [, index] = candidates.splice(pick, 1)[0]
    parts[index] = typoWord(parts[index], rand)
  }
  return parts.join(' ')
}
