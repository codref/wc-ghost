// Detects which kind of ASCII-armored OpenPGP block a text contains.
const MARKERS = [
  ['-----BEGIN PGP PRIVATE KEY BLOCK-----', 'private-key'],
  ['-----BEGIN PGP PUBLIC KEY BLOCK-----', 'public-key'],
  ['-----BEGIN PGP SIGNED MESSAGE-----', 'signed-message'],
  ['-----BEGIN PGP SIGNATURE-----', 'signature'],
  ['-----BEGIN PGP MESSAGE-----', 'message']
]

export function detectArmor(text) {
  if (typeof text !== 'string' || text.length === 0) return null
  let best = null
  let bestIndex = Infinity
  for (const [marker, type] of MARKERS) {
    const index = text.indexOf(marker)
    if (index > -1 && index < bestIndex) {
      best = type
      bestIndex = index
    }
  }
  return best
}

export const ARMOR_LABELS = {
  'private-key': 'Private key',
  'public-key': 'Public key',
  'signed-message': 'Signed message',
  signature: 'Detached signature',
  message: 'Encrypted message'
}

export function groupFingerprint(fingerprint = '') {
  return String(fingerprint).toUpperCase().replace(/(.{4})/g, '$1 ').trim()
}
