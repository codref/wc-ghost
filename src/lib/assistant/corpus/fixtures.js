// Keyring fixtures shared by the evaluation script and the tests.
export const NOW = new Date('2026-06-01T00:00:00Z').getTime()

export function entry(overrides = {}) {
  const id = overrides.id || 'aaaaaaaaaaaaaaaa'
  const name = overrides.name ?? 'Alice'
  const email = overrides.email ?? 'alice@example.com'
  return {
    id,
    fingerprint: `0000000000000000000000${id}`.slice(-40),
    name,
    email,
    userId: `${name} <${email}>`,
    hasSecret: false,
    hasPublic: true,
    locked: false,
    canEncrypt: true,
    canSign: false,
    expired: false,
    revoked: false,
    unsaved: false,
    ready: true,
    error: '',
    algorithm: { algorithm: 'eddsa', curve: 'ed25519' },
    created: '2026-01-01T00:00:00Z',
    expires: null,
    record: {},
    ...overrides
  }
}

export const me = entry({ id: '1111111111111111', name: 'Dave', email: 'dave@example.com', hasSecret: true, locked: true, canSign: true })
export const erin = entry({ id: '2222222222222222', name: 'Erin', email: 'erin@example.com' })
export const erin2 = entry({ id: '3333333333333333', name: 'Erin Work', email: 'erin@work.example' })
export const frank = entry({ id: '4444444444444444', name: 'Frank', email: 'frank@example.com' })

export const ctx = (entries, extra = {}) => ({
  entries,
  prefs: { backedUpIds: entries.map((e) => e.id), defaultSignerId: me.id, ...extra.prefs },
  view: 'encrypt',
  now: NOW,
  ...extra
})

/** The keyring used by the evaluation: one identity, two contacts. */
export const EVAL_CTX = ctx([me, erin, frank], { view: '' })
