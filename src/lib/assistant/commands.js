// Console commands for the assistant. Pure: return responses with action descriptors.
import { audit, shortLabel } from './audit.js'
import { TARGETS, TOURS, TOUR_BY_ID, findTarget, findTour } from './tours.js'

export const VIEWS = {
  encrypt: ['encrypt', 'enc'],
  decrypt: ['decrypt', 'dec'],
  sign: ['sign'],
  verify: ['verify'],
  hide: ['hide', 'reveal', 'stego', 'steganography'],
  keyring: ['keyring', 'keys', 'contacts'],
  generate: ['generate', 'new', 'newkey', 'new-key', 'create']
}

const viewOf = (word = '') => Object.keys(VIEWS).find((view) => VIEWS[view].includes(word.toLowerCase())) || null

const text = (value) => ({ type: 'text', text: value })
const warnBlock = (value) => ({ type: 'warn', text: value })
const reply = (blocks, actions = [], extra = {}) => ({ blocks, actions, ...extra })

const flags = (entry) =>
  [
    entry.hasSecret ? 'secret' : 'public',
    entry.locked ? 'locked' : entry.hasSecret ? 'no-pass' : '',
    entry.expired ? 'expired' : '',
    entry.revoked ? 'revoked' : '',
    entry.unsaved ? 'unsaved' : ''
  ].filter(Boolean)

export const keyRow = (entry, defaultId = '') => ({
  id: entry.id,
  name: entry.name,
  email: entry.email,
  flags: flags(entry),
  isDefault: entry.id === defaultId
})

const showAction = (entry) => ({ label: entry.email || entry.name, icon: 'person', type: 'say', args: { text: `show 0x${entry.id}` } })

/** Resolve a user-typed key reference. Returns { match, candidates }. */
export function resolveRef(entries, rawRef = '') {
  const ref = String(rawRef).trim().replace(/^["'<]|["'>]$/g, '')
  if (!ref) return { match: null, candidates: [] }
  const lower = ref.toLowerCase()
  const hex = lower.replace(/^0x/, '').replace(/\s+/g, '')
  if (/^[0-9a-f]{8,40}$/.test(hex)) {
    const byHex = entries.filter(
      (entry) => entry.id.toLowerCase().endsWith(hex) || String(entry.fingerprint || '').toLowerCase().endsWith(hex)
    )
    if (byHex.length) return byHex.length === 1 ? { match: byHex[0], candidates: byHex } : { match: null, candidates: byHex }
  }
  const byEmail = entries.filter((entry) => entry.email && entry.email.toLowerCase() === lower)
  if (byEmail.length === 1) return { match: byEmail[0], candidates: byEmail }
  if (byEmail.length > 1) return { match: null, candidates: byEmail }
  const byName = entries.filter((entry) => entry.name.toLowerCase() === lower)
  if (byName.length === 1) return { match: byName[0], candidates: byName }
  const fuzzy = entries.filter((entry) => entry.userId.toLowerCase().includes(lower))
  if (fuzzy.length === 1) return { match: fuzzy[0], candidates: fuzzy }
  return { match: null, candidates: fuzzy }
}

function withRef(ctx, ref, verb, fn, { filter = () => true, need = 'a key' } = {}) {
  if (!ref) return reply([text(`Usage: ${verb} <name | email | 0xID>`)])
  const pool = ctx.entries.filter(filter)
  const { match, candidates } = resolveRef(pool, ref)
  if (match) return fn(match)
  if (candidates.length > 1) {
    return reply([text(`"${ref}" matches ${candidates.length} keys. Which one?`)], candidates.slice(0, 6).map((entry) => ({
      label: shortLabel(entry),
      icon: 'person',
      type: 'say',
      args: { text: `${verb} 0x${entry.id}` }
    })))
  }
  const other = resolveRef(ctx.entries, ref).match
  if (other) return reply([warnBlock(`${shortLabel(other)} is not ${need}.`)])
  return reply([text(`No key in your keyring matches "${ref}".`)], [
    { label: `Search keyserver for ${ref}`, icon: 'travel_explore', type: 'import', args: { text: ref, keyserver: true } }
  ])
}

export const COMMANDS = [
  {
    verbs: ['help', 'commands', '?'],
    usage: 'help',
    summary: 'list commands',
    run: () =>
      reply(
        [
          text('Commands (or just ask in plain English):'),
          { type: 'kv', rows: COMMANDS.filter((cmd) => !cmd.hidden).map((cmd) => [cmd.usage, cmd.summary]) },
          text('<ref> can be a name, an email, or a key ID like 0x1A2B3C4D.')
        ],
        [],
        { suggestions: ['status', 'keys', 'what is PGP?'] }
      )
  },
  {
    verbs: ['status', 'audit', 'check', 'health', 'doctor'],
    usage: 'status',
    summary: 'check the keyring for problems',
    run: (args, ctx) => {
      const findings = audit(ctx.entries, ctx.prefs, ctx.now, ctx.secrets || [])
      const actions = []
      const seen = new Set()
      for (const finding of findings) {
        if (!finding.action) continue
        const key = JSON.stringify(finding.action)
        if (seen.has(key)) continue
        seen.add(key)
        actions.push(finding.action)
      }
      return reply([{ type: 'findings', items: findings }], actions.slice(0, 5))
    }
  },
  {
    verbs: ['keys', 'ls', 'list'],
    usage: 'keys [mine|contacts]',
    summary: 'list keys in this browser',
    run: (args, ctx) => {
      const scope = (args[0] || '').toLowerCase()
      const rows = ctx.entries.filter((entry) =>
        /^(mine|my|secret|own)$/.test(scope) ? entry.hasSecret : /^(contacts?|public|others)$/.test(scope) ? !entry.hasSecret : true
      )
      if (!rows.length) return reply([text(ctx.entries.length ? 'No keys in that group.' : 'Your keyring is empty.')], [
        { label: 'Create my key', icon: 'add_moderator', type: 'navigate', args: { view: 'generate' } },
        { label: 'Import a key', icon: 'content_paste', type: 'import', args: { text: '' } }
      ])
      return reply([{ type: 'keys', rows: rows.map((entry) => keyRow(entry, ctx.prefs.defaultSignerId)) }], [], {
        suggestions: rows.slice(0, 3).map((entry) => `show 0x${entry.id}`)
      })
    }
  },
  {
    verbs: ['show', 'whois', 'info', 'details', 'inspect'],
    usage: 'show <ref>',
    summary: 'key details',
    run: (args, ctx) =>
      withRef(ctx, args.join(' '), 'show', (entry) => {
        const algorithm = entry.algorithm ? [entry.algorithm.algorithm, entry.algorithm.curve, entry.algorithm.bits && `${entry.algorithm.bits} bits`].filter(Boolean).join(' · ') : '?'
        const expires = entry.expires && entry.expires !== Infinity ? new Date(entry.expires) : null
        const actions = [{ label: 'Open details', icon: 'open_in_new', type: 'navigate', args: { view: 'keyring', payload: { focusId: entry.id } } }]
        if (entry.canEncrypt) actions.push({ label: `Encrypt to ${entry.name}`, icon: 'lock', type: 'navigate', args: { view: 'encrypt', payload: { recipientId: entry.id } } })
        if (entry.hasPublic || entry.hasSecret) actions.push({ label: 'Copy public key', icon: 'content_copy', type: 'copy', args: { id: entry.id } })
        if (entry.unsaved) actions.push({ label: 'Save', icon: 'save', type: 'save', args: { id: entry.id } })
        return reply([
          { type: 'kv', rows: [
            ['User ID', entry.userId],
            ['Key ID', `0x${entry.id.toUpperCase()}`],
            ['Fingerprint', String(entry.fingerprint || '').toUpperCase().replace(/(.{4})/g, '$1 ').trim()],
            ['Type', entry.hasSecret ? 'your key (secret + public)' : 'contact (public only)'],
            ['Algorithm', algorithm],
            ['Created', entry.created ? new Date(entry.created).toLocaleDateString() : '?'],
            ['Expires', expires && !Number.isNaN(expires.getTime()) ? expires.toLocaleDateString() : 'never'],
            ['Status', flags(entry).join(', ') + (entry.id === ctx.prefs.defaultSignerId ? ', default identity' : '')]
          ] }
        ], actions)
      })
  },
  {
    verbs: ['whoami', 'me', 'identity', 'identities'],
    usage: 'whoami',
    summary: 'your identities and the default one',
    run: (args, ctx) => {
      const mine = ctx.entries.filter((entry) => entry.hasSecret)
      if (!mine.length) return reply([text('You have no identity (secret key) in this browser yet.')], [
        { label: 'Create my key', icon: 'add_moderator', type: 'navigate', args: { view: 'generate' } }
      ])
      const current = mine.find((entry) => entry.id === ctx.prefs.defaultSignerId)
      return reply(
        [
          text(current ? `Default identity: ${shortLabel(current)}.` : 'No default identity set; the first usable key is preselected.'),
          { type: 'keys', rows: mine.map((entry) => keyRow(entry, ctx.prefs.defaultSignerId)) }
        ],
        mine.filter((entry) => entry !== current && entry.canSign).slice(0, 3).map((entry) => ({
          label: `Make ${entry.email || entry.name} default`, icon: 'star', type: 'default', args: { id: entry.id }
        }))
      )
    }
  },
  {
    verbs: ['go', 'open', 'goto', 'cd'],
    usage: 'go <screen>',
    summary: 'jump to: encrypt, decrypt, sign, verify, keyring, new',
    run: (args) => {
      const view = viewOf(args[0])
      if (!view) return reply([text(`Where to? ${Object.keys(VIEWS).join(', ')}`)])
      return reply([text(`→ ${view}`)], [], { run: { type: 'navigate', args: { view } } })
    }
  },
  {
    verbs: ['encrypt', 'write'],
    usage: 'encrypt [to] <ref>',
    summary: 'open Encrypt with that recipient',
    run: (args, ctx) => {
      const rest = args[0]?.toLowerCase() === 'to' ? args.slice(1) : args
      if (!rest.length) return reply([text('→ encrypt')], [], { run: { type: 'navigate', args: { view: 'encrypt' } } })
      return withRef(ctx, rest.join(' '), 'encrypt to', (entry) =>
        reply([text(`→ encrypt to ${shortLabel(entry)}`)], [], { run: { type: 'navigate', args: { view: 'encrypt', payload: { recipientId: entry.id } } } }),
        { filter: (entry) => entry.canEncrypt, need: 'usable for encryption (expired, revoked or no encryption subkey)' })
    }
  },
  {
    verbs: ['import', 'add'],
    usage: 'import',
    summary: 'paste or load a key',
    run: () => reply([text('Opening import…')], [], { run: { type: 'import', args: { text: '' } } })
  },
  {
    verbs: ['search', 'find', 'lookup', 'fetch'],
    usage: 'search <email|0xID>',
    summary: 'search keys.openpgp.org (network!)',
    run: (args, ctx) => {
      const query = args.join(' ').trim()
      if (query) {
        const local = resolveRef(ctx.entries, query)
        if (local.match) return reply([text(`Already in your keyring: ${shortLabel(local.match)}.`)], [showAction(local.match)])
      }
      return reply([text(query ? `Searching keys.openpgp.org for "${query}". The keyserver will see this query.` : 'Opening keyserver search…')], [], {
        run: { type: 'import', args: { text: query, keyserver: true } }
      })
    }
  },
  {
    verbs: ['generate', 'gen', 'newkey', 'keygen'],
    usage: 'generate [name] [email]',
    summary: 'create a key pair (prefilled)',
    run: (args) => {
      const email = args.find((arg) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(arg.replace(/^<|>$/g, '')))
      const name = args.filter((arg) => arg !== email).join(' ').trim()
      const payload = name || email ? { name, email: email ? email.replace(/^<|>$/g, '') : '' } : undefined
      return reply([text(payload ? `→ new key for ${[name, email].filter(Boolean).join(' ')}. Choose a passphrase there.` : '→ new key')], [], {
        run: { type: 'navigate', args: { view: 'generate', payload } }
      })
    }
  },
  {
    verbs: ['save'],
    usage: 'save <ref|all>',
    summary: 'keep an unsaved key in this browser',
    run: (args, ctx) => {
      const unsaved = ctx.entries.filter((entry) => entry.unsaved)
      if (!unsaved.length) return reply([text('Nothing to save: every key is already stored in this browser.')])
      if (!args.length || args[0].toLowerCase() === 'all') {
        return reply([text(`Saving ${unsaved.length} key(s).`)], [], { run: { type: 'save', args: { id: 'all' } } })
      }
      return withRef(ctx, args.join(' '), 'save', (entry) => reply([text(`Saving ${shortLabel(entry)}.`)], [], { run: { type: 'save', args: { id: entry.id } } }), {
        filter: (entry) => entry.unsaved,
        need: 'unsaved'
      })
    }
  },
  {
    verbs: ['delete', 'rm', 'remove', 'del'],
    usage: 'delete <ref>',
    summary: 'delete a key (asks first, undoable)',
    run: (args, ctx) =>
      withRef(ctx, args.join(' '), 'delete', (entry) => reply([text(`Requesting deletion of ${shortLabel(entry)}…`)], [], { run: { type: 'delete', args: { id: entry.id } } }))
  },
  {
    verbs: ['default', 'use', 'iam'],
    usage: 'default <ref>',
    summary: 'set your default identity',
    run: (args, ctx) =>
      withRef(ctx, args.join(' '), 'default', (entry) => reply([text(`Default identity is now ${shortLabel(entry)}.`)], [], { run: { type: 'default', args: { id: entry.id } } }), {
        filter: (entry) => entry.canSign,
        need: 'one of your usable secret keys'
      })
  },
  {
    verbs: ['copy', 'pubkey'],
    usage: 'copy <ref>',
    summary: 'copy a public key to the clipboard',
    run: (args, ctx) => {
      if (!args.length) {
        const mine = ctx.entries.find((entry) => entry.id === ctx.prefs.defaultSignerId) || ctx.entries.find((entry) => entry.hasSecret)
        if (!mine) return reply([text('Usage: copy <ref>')])
        args = [`0x${mine.id}`]
      }
      return withRef(ctx, args.join(' '), 'copy', (entry) => reply([text(`Public key of ${shortLabel(entry)} copied. Safe to share.`)], [], { run: { type: 'copy', args: { id: entry.id } } }))
    }
  },
  {
    verbs: ['backup'],
    usage: 'backup',
    summary: 'download the whole keyring as JSON',
    run: (args, ctx) => {
      if (!ctx.entries.length) return reply([text('Nothing to back up yet.')])
      return reply([text('Downloading pgp-keys.json. It contains your secret keys: store it safely.')], [], { run: { type: 'backup' } })
    }
  },
  {
    verbs: ['lock'],
    usage: 'lock',
    summary: 'forget unlocked secret keys',
    run: () => reply([text('All unlocked keys forgotten.')], [], { run: { type: 'lock' } })
  },
  {
    verbs: ['tour', 'tours', 'guide', 'walkthrough'],
    usage: 'tour [name]',
    summary: 'guided tour: basics, encrypt, decrypt, sign, verify, keyring, privacy',
    run: (args) => {
      const query = args.join(' ').toLowerCase()
      const tour = query ? TOUR_BY_ID[query] || findTour(query) : null
      if (tour) return reply([], [], { run: { type: 'tour', args: { id: tour.id } } })
      return reply([text(query ? `No tour about "${query}". Pick one:` : 'Pick a tour. Steps highlight the screen; Enter or Next moves on.')],
        TOURS.map((item) => ({ label: `${item.title} (${item.steps.length})`, icon: 'tour', type: 'tour', args: { id: item.id } })))
    }
  },
  {
    verbs: ['where', 'highlight', 'point', 'locate'],
    usage: 'where <thing>',
    summary: 'blink the part of the screen you need',
    run: (args) => {
      const query = args.join(' ').toLowerCase().replace(/^(is|are|the|do i find)\s+/, '')
      const id = TARGETS[query] ? query : findTarget(query)
      if (!id) return reply([text(`I don't know where "${query}" is. Try: backup, keyserver, recipients, passphrase, lock, log…`)])
      return reply([], [], { run: { type: 'highlight', args: { target: id } } })
    }
  },
  {
    verbs: ['clear', 'cls'],
    usage: 'clear',
    summary: 'clear this conversation',
    run: () => reply([], [], { run: { type: 'clear' } })
  }
]

const VERB_MAP = new Map(COMMANDS.flatMap((cmd) => cmd.verbs.map((verb) => [verb, cmd])))
export const ALL_VERBS = [...VERB_MAP.keys()].filter((verb) => verb !== '?')

// Verbs that also read as plain English when typed alone: they need an argument to count as a command.
const NEEDS_ARGS = new Set(['where', 'highlight', 'point', 'locate', 'show', 'whois', 'info', 'details', 'inspect', 'go', 'open', 'goto', 'cd', 'delete', 'rm', 'remove', 'del', 'default', 'use', 'iam', 'find', 'lookup', 'fetch', 'write', 'identities'])
const FILLER = /^(a|an|the|my|this|that|it|something|some|me|is|are|do|does|can|should|vs|or|and)$/i

/**
 * Parse a command line. Natural-language input returns null.
 * A leading '/' always means command; otherwise the first word must be a verb and the
 * line must look like a command (short, no question mark, no filler words).
 */
export function parseCommand(input) {
  let line = String(input || '').trim()
  const forced = line.startsWith('/')
  if (forced) line = line.slice(1).trim()
  const words = line.split(/\s+/).filter(Boolean)
  if (!words.length) return null
  const verb = words[0].toLowerCase()
  const cmd = VERB_MAP.get(verb)
  if (!cmd) return null
  const args = words.slice(1)
  if (!forced) {
    if (verb !== '?' && line.endsWith('?')) return null
    if (args.length > 4) return null
    if (args.length && FILLER.test(args[0])) return null
    // "encrypt with a password", "encrypt without keys": a request for password mode, not a recipient
    if (cmd.verbs.includes('encrypt') && /^(with|using|without|via|by)$/i.test(args[0] || '')) return null
    if (!args.length && NEEDS_ARGS.has(verb)) return null
    if (cmd.verbs.includes('go') && !viewOf(args[0])) return null
  }
  return { cmd, verb, args }
}

export function runCommand(parsed, ctx) {
  return parsed.cmd.run(parsed.args, ctx)
}
