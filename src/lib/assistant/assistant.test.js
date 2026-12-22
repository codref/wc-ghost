// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { respond, greeting } from './engine.js'
import { audit, warnCount, weakAlgorithm } from './audit.js'
import { parseCommand, resolveRef } from './commands.js'
import { normalize, extractRecipient } from './intents.js'

const NOW = new Date('2026-06-01T00:00:00Z').getTime()

function entry(overrides = {}) {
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

const me = entry({ id: '1111111111111111', name: 'Dave', email: 'dave@example.com', hasSecret: true, locked: true, canSign: true })
const erin = entry({ id: '2222222222222222', name: 'Erin', email: 'erin@example.com' })
const erin2 = entry({ id: '3333333333333333', name: 'Erin Work', email: 'erin@work.example' })
const ctx = (entries, extra = {}) => ({ entries, prefs: { backedUpIds: entries.map((e) => e.id), defaultSignerId: me.id, ...extra.prefs }, view: 'encrypt', now: NOW, ...extra })

describe('intent routing', () => {
  const cases = [
    ['What leaves my browser?', 'topic:sec-network'],
    ['does this send my data to a server', 'topic:sec-network'],
    ['is this safe', 'topic:sec-overview'],
    ['where are my keys stored', 'topic:sec-storage'],
    ['what is PGP', 'topic:pgp-what'],
    ['why is pgp still used', 'topic:pgp-why'],
    ['difference between public and private key', 'topic:pgp-keypair'],
    ["what's a fingerprint", 'topic:pgp-fingerprint'],
    ['rsa or curve25519?', 'topic:pgp-algorithms'],
    ['should my key expire', 'topic:pgp-expiry'],
    ['detached vs clearsign', 'topic:pgp-signature-types'],
    ['who are you', 'topic:sec-assistant'],
    ['how does this work', 'topic:app-overview'],
    ['keyboard shortcuts', 'topic:app-shortcuts'],
    ['I forgot my passphrase', 'topic:situation-lost-passphrase'],
    ['my key was leaked', 'topic:situation-compromised'],
    ["I'm new here", 'situation:new-user'],
    ['I want to send a secret message to erin@example.com', 'situation:write-to'],
    ['I received an encrypted message', 'situation:received-message'],
    ['Bob sent me his public key', 'situation:received-key'],
    ['I need to sign a document', 'situation:prove-authorship'],
    ['is this really from Bob?', 'situation:check-authorship'],
    ['I bought a new laptop', 'situation:move-keys'],
    ['my keys disappeared', 'situation:lost-key']
  ]
  it.each(cases)('%s → %s', (input, source) => {
    expect(respond(input, ctx([me, erin])).source).toBe(source)
  })

  it('falls back with suggestions on gibberish', () => {
    const res = respond('qwzx blorp', ctx([me]))
    expect(res.source).toBe('fallback')
    expect(res.suggestions.length).toBeGreaterThan(0)
  })
})

describe('write-to situation', () => {
  it('preselects a known recipient', () => {
    const res = respond('I want to write to erin@example.com', ctx([me, erin]))
    expect(res.actions[0]).toMatchObject({ type: 'navigate', args: { view: 'encrypt', payload: { recipientId: erin.id } } })
  })
  it('finds a recipient by name', () => {
    const res = respond('I need to send a message to Dave', ctx([me, erin]))
    expect(res.actions[0].args.payload.recipientId).toBe(me.id)
  })
  it('offers keyserver search when unknown', () => {
    const res = respond('I want to send a secret to zed@example.org', ctx([me]))
    expect(res.actions[0]).toMatchObject({ type: 'import', args: { text: 'zed@example.org', keyserver: true } })
  })
  it('refuses expired recipients', () => {
    const old = entry({ id: '4444444444444444', name: 'Old', email: 'old@example.com', expired: true, canEncrypt: false })
    const res = respond('I want to write to old@example.com', ctx([me, old]))
    expect(res.blocks[0].type).toBe('warn')
  })
  it('extracts recipients', () => {
    expect(extractRecipient('send to Bob about lunch', normalize('send to Bob about lunch'))).toBe('bob')
    expect(extractRecipient('write to 0xABCDEF0123456789', normalize('write to 0xABCDEF0123456789'))).toBe('0xABCDEF0123456789')
  })
})

describe('commands', () => {
  it('parses commands and leaves prose alone', () => {
    expect(parseCommand('status').verb).toBe('status')
    expect(parseCommand('/delete erin').args).toEqual(['erin'])
    expect(parseCommand('encrypt to erin').args).toEqual(['to', 'erin'])
    expect(parseCommand('show')).toBeNull()
    expect(parseCommand('show my keys?')).toBeNull()
    expect(parseCommand('delete a key from my keyring')).toBeNull()
    expect(parseCommand('go somewhere')).toBeNull()
    expect(parseCommand('what is pgp')).toBeNull()
  })

  it('resolves refs: exact, ambiguous, none', () => {
    const entries = [me, erin, erin2]
    expect(resolveRef(entries, '0x2222222222222222').match).toBe(erin)
    expect(resolveRef(entries, '22222222').match).toBe(erin)
    expect(resolveRef(entries, 'erin@example.com').match).toBe(erin)
    expect(resolveRef(entries, 'erin').match).toBe(erin) // exact name wins
    expect(resolveRef(entries, 'eri').candidates).toHaveLength(2)
    expect(resolveRef(entries, 'nobody').match).toBeNull()
  })

  it('go navigates', () => {
    expect(respond('go decrypt', ctx([me])).run).toEqual({ type: 'navigate', args: { view: 'decrypt' } })
  })

  it('delete asks the host (which confirms) and handles ambiguity', () => {
    expect(respond('delete erin@example.com', ctx([me, erin])).run).toEqual({ type: 'delete', args: { id: erin.id } })
    const amb = respond('delete eri', ctx([me, erin, erin2]))
    expect(amb.run).toBeUndefined()
    expect(amb.actions).toHaveLength(2)
    expect(respond('delete zed', ctx([me])).actions[0].type).toBe('import')
  })

  it('default only accepts own keys', () => {
    expect(respond('default erin', ctx([me, erin])).blocks[0].type).toBe('warn')
    expect(respond('default dave', ctx([me, erin])).run).toEqual({ type: 'default', args: { id: me.id } })
  })

  it('save all only when needed', () => {
    expect(respond('save all', ctx([me])).run).toBeUndefined()
    expect(respond('save all', ctx([me, { ...erin, unsaved: true }])).run).toEqual({ type: 'save', args: { id: 'all' } })
  })

  it('generate prefills name and email', () => {
    expect(respond('generate Dave dave@x.org', ctx([])).run.args.payload).toEqual({ name: 'Dave', email: 'dave@x.org' })
  })

  it('keys lists entries', () => {
    const res = respond('keys mine', ctx([me, erin]))
    expect(res.blocks[0].rows.map((row) => row.id)).toEqual([me.id])
  })

  it('search short-circuits keys already present', () => {
    expect(respond('search erin@example.com', ctx([me, erin])).run).toBeUndefined()
    expect(respond('search zed@example.org', ctx([me])).run).toEqual({ type: 'import', args: { text: 'zed@example.org', keyserver: true } })
  })
})

describe('audit', () => {
  const codes = (entries, prefs = {}) => audit(entries, prefs, NOW).map((f) => f.code)

  it('flags empty and missing secret keys', () => {
    expect(codes([])).toEqual(['empty'])
    expect(codes([erin])).toContain('no-secret')
  })
  it('flags unsaved, expired, expiring, unprotected, weak, no backup', () => {
    const list = [
      { ...me, locked: false },
      { ...erin, unsaved: true },
      entry({ id: '5555555555555555', email: 'x@example.com', expired: true }),
      entry({ id: '6666666666666666', email: 'y@example.com', expires: new Date(NOW + 5 * 86400000).toISOString() }),
      entry({ id: '7777777777777777', email: 'z@example.com', algorithm: { algorithm: 'rsaEncryptSign', bits: 2048 } })
    ]
    const found = codes(list)
    for (const code of ['unsaved', 'expired', 'expiring', 'unprotected', 'weak-algo', 'no-backup']) expect(found).toContain(code)
  })
  it('is healthy with a backed-up protected key', () => {
    expect(codes([me, erin], { backedUpIds: [me.id], defaultSignerId: me.id })).toEqual(['healthy'])
    expect(warnCount(audit([me, erin], { backedUpIds: [me.id] }, NOW))).toBe(0)
  })
  it('detects weak algorithms', () => {
    expect(weakAlgorithm({ algorithm: 'ecdh', curve: 'p256' })).toBe('curve p256')
    expect(weakAlgorithm({ algorithm: 'ecdh', curve: 'brainpoolP384r1' })).toBe('curve brainpoolP384r1')
    expect(weakAlgorithm({ algorithm: 'rsaEncryptSign', bits: 4096 })).toBe('')
  })
})

describe('safety', () => {
  const message = '-----BEGIN PGP MESSAGE-----\n\nwcBMA0secretpayload\n-----END PGP MESSAGE-----'
  const priv = '-----BEGIN PGP PRIVATE KEY BLOCK-----\n\nxVgEZsecret\n-----END PGP PRIVATE KEY BLOCK-----'

  it('never echoes armored input', () => {
    for (const input of [message, priv, `hey look ${message}`]) {
      const res = respond(input, ctx([me]))
      expect(res.source).toBe('armor')
      expect(JSON.stringify(res.blocks)).not.toContain('secret')
      expect(res.redact).toMatch(/redacted/)
      expect(res.actions[0].type).toBe('route-armor')
    }
  })
  it('warns on private keys', () => {
    expect(respond(priv, ctx([me])).blocks.some((b) => b.type === 'warn')).toBe(true)
  })
  it('greeting mentions keyring issues', () => {
    const res = greeting({ entries: [erin], prefs: {}, view: 'decrypt', now: NOW })
    expect(res.blocks.some((b) => b.type === 'warn')).toBe(true)
    expect(res.suggestions[0]).toBe('status')
  })
})

describe('tours and highlights', () => {
  it.each([
    ['give me a tour', 'basics'],
    ['show me how to encrypt', 'encrypt'],
    ['walk me through the keyring', 'keyring'],
    ['tour privacy', 'privacy'],
    ['tour decrypt', 'decrypt']
  ])('%s → tour %s', (input, id) => {
    expect(respond(input, ctx([me])).run).toEqual({ type: 'tour', args: { id } })
  })

  it.each([
    ['where is the backup button?', 'keyring.backup'],
    ["I can't find the keyserver", 'keyring.keyserver'],
    ['where do I set the passphrase', 'generate.passphrase'],
    ['where lock', 'header.lock'],
    ['highlight recipients', 'encrypt.recipients']
  ])('%s → highlight %s', (input, target) => {
    expect(respond(input, ctx([me])).run).toEqual({ type: 'highlight', args: { target } })
  })

  it('keeps "where are my keys stored" as a knowledge answer', () => {
    expect(respond('where are my keys stored', ctx([me])).source).toBe('topic:sec-storage')
  })

  it('lists tours when none is named', () => {
    const res = respond('tour', ctx([me]))
    expect(res.run).toBeUndefined()
    expect(res.actions.every((action) => action.type === 'tour')).toBe(true)
  })

  it('every tour step and topic extra points to a known target or tour', async () => {
    const { TARGETS, TOURS, TOUR_BY_ID, TOPIC_EXTRAS } = await import('./tours.js')
    for (const tour of TOURS) for (const step of tour.steps) expect(TARGETS[step.target], `${tour.id}:${step.target}`).toBeTruthy()
    for (const actions of Object.values(TOPIC_EXTRAS)) {
      for (const action of actions) {
        if (action.type === 'tour') expect(TOUR_BY_ID[action.args.id]).toBeTruthy()
        else expect(TARGETS[action.args.target]).toBeTruthy()
      }
    }
  })

  it('topics offer tour buttons', () => {
    expect(respond('how do i encrypt', ctx([me])).actions[0]).toMatchObject({ type: 'tour', args: { id: 'encrypt' } })
  })
})

// ---------------------------------------------------------------- NLU v2: registry, classifier, dialogue
describe('intent registry and model', async () => {
  const { INTENTS, LABELS } = await import('./registry.js')
  const { TRAIN } = await import('./corpus/train.js')
  const MODEL = (await import('./model.json')).default
  const { corpusHash } = await import('../../../scripts/train-assistant.mjs')
  const { readFileSync } = await import('node:fs')
  const { normalize: norm } = await import('./features.js')

  it('every intent has enough training examples', () => {
    for (const intent of INTENTS) expect(intent.examples.length, intent.id).toBeGreaterThanOrEqual(8)
    for (const key of Object.keys(TRAIN)) expect(LABELS, `unknown label ${key}`).toContain(key)
  })

  it('shipped model matches the corpus (run `npm run train:assistant` after editing examples)', () => {
    expect(MODEL.corpusHash).toBe(corpusHash())
    expect(MODEL.labels).toEqual(LABELS)
  })

  it('held-out evaluation sentences never appear in training', () => {
    const trained = new Set(Object.values(TRAIN).flat().map(norm))
    const held = readFileSync(new URL('./corpus/eval.jsonl', import.meta.url), 'utf8').trim().split('\n').map((line) => JSON.parse(line))
    expect(held.filter((item) => item.set !== 'legacy' && trained.has(norm(item.text))).map((item) => item.text)).toEqual([])
  })

  it('every intent title routes back to its intent (suggestion chips, clarify buttons)', () => {
    for (const intent of INTENTS) expect(respond(intent.title, ctx([me, erin])).source, intent.title).toBe(intent.id)
  })
})

describe('password encryption', () => {
  it('routes "no key" and password phrasing to password mode', () => {
    for (const input of ['my friend has no pgp key', 'encrypt with a password', 'encrypt without keys', 'the recipient doesnt use pgp']) {
      const res = respond(input, ctx([me]))
      expect(res.source, input).toBe('situation:no-key-recipient')
      expect(res.actions[0].args.payload.mode).toBe('password')
    }
  })

  it('explains how to share the password', () => {
    expect(respond('how do i send the password', ctx([me])).source).toBe('topic:pgp-share-password')
  })

  it('write-to offers a password when the recipient is unknown', () => {
    const res = respond('send a message to zoe@nowhere.org', ctx([me]))
    expect(res.source).toBe('situation:write-to')
    expect(res.actions.some((action) => action.args?.payload?.mode === 'password')).toBe(true)
  })

  it('audit reports unsaved and cleartext-stored passwords', () => {
    const codes = audit([me], { backedUpIds: [me.id] }, NOW, [{ id: '1', unsaved: true }, { id: '2', unsaved: false }]).map((f) => f.code)
    expect(codes).toContain('unsaved-secret')
    expect(codes).toContain('secrets-cleartext')
  })
})

describe('robustness', () => {
  it('handles typos in domain words', () => {
    const res = respond('ecnrypt to erin', ctx([me, erin]))
    expect(res.source).toBe('situation:write-to')
    expect(res.actions[0].args.payload.recipientId).toBe(erin.id)
    expect(respond('what are the steps to decrpt', ctx([me])).source).toBe('topic:app-decrypt')
  })

  it('is deterministic', () => {
    const a = respond('can someone fake a key with my name', ctx([me, erin]))
    const b = respond('can someone fake a key with my name', ctx([me, erin]))
    expect(b).toEqual(a)
  })

  it('rejects out-of-scope input', () => {
    for (const input of ['what is the weather in paris', 'order me a pizza', 'qwzx blorp']) expect(respond(input, ctx([me])).source).toBe('fallback')
  })

  it('stays above an accuracy floor on held-out paraphrases', async () => {
    const { readFileSync } = await import('node:fs')
    const { EVAL_CTX } = await import('./corpus/fixtures.js')
    const held = readFileSync(new URL('./corpus/eval.jsonl', import.meta.url), 'utf8').trim().split('\n').map((line) => JSON.parse(line)).filter((item) => item.set === 'paraphrase')
    const correct = held.filter((item) => respond(item.text, EVAL_CTX).source === item.expect).length
    expect(correct / held.length).toBeGreaterThanOrEqual(0.8)
  })
})

describe('spelling and masking', async () => {
  const { editDistance, buildVocabulary, correctWord } = await import('./spell.js')
  const { maskEntities, stem, featurize } = await import('./features.js')

  it('computes Damerau distance with transpositions', () => {
    expect(editDistance('snet', 'sent')).toBe(1)
    expect(editDistance('decrpt', 'decrypt')).toBe(1)
    expect(editDistance('abc', 'xyz', 1)).toBe(2) // early exit above max
  })

  it('corrects only out-of-vocabulary words', () => {
    const vocab = buildVocabulary(['backup my keys', 'backup now', 'back up'])
    expect(correctWord(vocab, 'baxkup')).toBe('backup')
    expect(correctWord(vocab, 'keys')).toBe('keys')
    expect(correctWord(vocab, 'zebra')).toBe('zebra')
  })

  it('masks emails, key ids and names', () => {
    expect(maskEntities('send to erin@example.com or 0xabcdef0123456789 or bob')).toBe('send to someone or somekey or someone')
  })

  it('stems and featurizes consistently', () => {
    expect(stem('encrypting')).toBe(stem('encrypted'))
    expect(stem('keys')).toBe('key')
    expect(featurize('my key')).toEqual(expect.arrayContaining(['w:my', 'w:key', 'b:my_key', 'c:<ke']))
  })
})

describe('decision', async () => {
  const { decide, DEFAULT_PARAMS } = await import('./nlu.js')
  const ranked = (...pairs) => Object.assign(pairs.map(([id, score]) => ({ id, score })), { coverage: 1 })

  it('runs a clear winner, clarifies a close call, falls back when weak or out of scope', () => {
    expect(decide(ranked(['topic:a', 0.6], ['topic:b', 0.1], ['none', 0.01])).kind).toBe('run')
    expect(decide(ranked(['topic:a', 0.3], ['topic:b', 0.28], ['none', 0.01])).kind).toBe('clarify')
    expect(decide(ranked(['topic:a', 0.1], ['none', 0.05])).kind).toBe('none')
    expect(decide(ranked(['none', 0.4], ['topic:a', 0.3])).kind).toBe('none')
    expect(decide(Object.assign(ranked(['topic:a', 0.6], ['none', 0.01]), { coverage: 0 }), DEFAULT_PARAMS).kind).toBe('none')
  })
})

describe('dialogue state', () => {
  const people = () => ctx([me, erin])
  const talk = (...lines) => {
    let state = {}
    return lines.map((line) => {
      const res = respond(line, people(), state)
      state = res.state
      return res
    })
  }

  it('fills a pending slot with a short answer', () => {
    const [ask, fill] = talk('i want to send a secret message', 'erin')
    expect(ask.state.pending).toEqual({ intent: 'situation:write-to', slot: 'recipient' })
    expect(fill.source).toBe('situation:write-to')
    expect(fill.actions[0].args.payload.recipientId).toBe(erin.id)
    expect(fill.state.pending).toBeNull()
  })

  it('drops the slot when the user asks something else', () => {
    const [, other] = talk('i want to send a secret message', 'what is a fingerprint')
    expect(other.source).toBe('topic:pgp-fingerprint')
  })

  it('walks related topics on "why?" and "more"', () => {
    const [first, why] = talk('what is pgp', 'why?')
    expect(first.source).toBe('topic:pgp-what')
    expect(why.source).toBe('topic:pgp-why')
  })

  it('resolves pronouns and ordinals to keys just mentioned', () => {
    const [, del] = talk('show erin@example.com', 'delete it')
    expect(del.run).toEqual({ type: 'delete', args: { id: erin.id } })
    const [, show] = talk('keys', 'show the second')
    expect(show.source).toBe('command:show')
  })

  it('runs offered buttons by ordinal and "yes"', () => {
    const [, ord] = talk('i want to send a secret message', 'the first one')
    expect(ord.run).toMatchObject({ type: 'navigate', args: { payload: { recipientId: erin.id } } })
    const [, yes] = talk('I received an encrypted message', 'yes')
    expect(yes.run).toMatchObject({ type: 'navigate', args: { view: 'decrypt' } })
  })

  it('never keeps armored text in state', () => {
    const [armor] = talk('-----BEGIN PGP MESSAGE-----\n\nwcBMA0secret\n-----END PGP MESSAGE-----')
    expect(JSON.stringify(armor.state)).not.toContain('secret')
  })
})
