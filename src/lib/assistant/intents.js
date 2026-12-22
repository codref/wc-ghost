// Situations (stateful, keyring-aware handlers), entity extraction and the exact navigation layer.
// Which handler runs is decided by nlu.js; the regex `test` of each situation is only a boost signal.
import { TOPIC_BY_ID } from './knowledge.js'
import { normalize } from './features.js'
import { resolveRef } from './commands.js'
import { shortLabel } from './audit.js'
import { TOUR_BY_ID, findTarget, findTour } from './tours.js'

export { normalize }

// ---------- entity extraction ----------
const EMAIL = /[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}/i
const HEXID = /\b0x[0-9a-f]{8,40}\b|\b[0-9a-f]{16}\b|\b[0-9a-f]{40}\b/i
const STOP = new Set(['a', 'an', 'the', 'my', 'some', 'someone', 'somebody', 'him', 'her', 'them', 'friend', 'colleague', 'contact', 'me', 'you', 'it', 'secret', 'message', 'encrypted', 'something'])

export function extractRecipient(raw, text) {
  const email = raw.match(EMAIL)?.[0]
  if (email) return email.replace(/[.,;:]+$/, '')
  const hex = raw.match(HEXID)?.[0]
  if (hex) return hex
  // "need to send a message to Dave": skip "to <verb>" and take the first real name
  const VERBS = /^(send|write|encrypt|share|email|message|text|tell|reach|contact|talk|be|get|use|have|do|make|sign|read|know|ask|give|keep)$/
  const match = [...text.matchAll(/\b(?:to|for|with)\s+([\p{L}][\p{L}\-.']*(?:\s+[\p{L}][\p{L}\-.']*)?)/gu)].find(
    (item) => !VERBS.test(item[1].split(' ')[0])
  )
  if (!match) return ''
  const words = match[1].split(' ').filter((word) => !STOP.has(word))
  // stop at verbs/prepositions following the name
  const cut = []
  for (const word of words) {
    if (/^(about|that|so|and|but|using|via|by|on|in|at|securely|privately|safely|now|today|who|which|because)$/.test(word)) break
    cut.push(word)
  }
  return cut.join(' ').trim()
}

const go = (view, label, icon, payload) => ({ label, icon, type: 'navigate', args: { view, payload } })
const PASSWORD_ACTION = { label: 'Encrypt with a password', icon: 'password', type: 'navigate', args: { view: 'encrypt', payload: { mode: 'password' } } }
// "they / my friend / the recipient … has no key / doesn't use pgp"
const THIRD_PERSON = /\b(they|he|she|them|him|her|friend|colleague|recipient|someone|somebody|person|client|mom|dad|mother|father|boss|lawyer|doctor|grandma|grandpa|family|people|sister|brother|wife|husband|partner|son|daughter|aunt|uncle|cousin|neighbou?r|customer|accountant|nobody|no one)\b/
const NO_KEY = /\b(no|without|doesn'?t have|don'?t have|hasn'?t got|haven'?t got|has no|have no|lacks?|doesn'?t use|don'?t use|never set up|not on)\b.*\b(keys?|pgp|gpg|certificates?|openpgp|public keys?)\b/
const t = (text) => ({ type: 'text', text })
const warn = (text) => ({ type: 'warn', text })

// ---------- situations: statements about what the user is trying to do ----------
// Each returns a response or null. ctx = { entries, prefs, view, raw }.
export const SITUATIONS = [
  {
    id: 'write-to',
    test: (text) =>
      /\b(want|need|like|have|going|how|help me|let me|trying)\b.*\b(write|send|email|message|encrypt|share|text)\b/.test(text) ||
      /^(write|send|encrypt|message|email)\b.*\bto\b/.test(text) ||
      /\bsend (a )?secret\b/.test(text) || /\bsecret message\b/.test(text),
    // Slot answer after "Who is it for?": "erin", "to erin@x.org", "0xABCD…"
    fill: (answer, ctx) => {
      const who = answer.trim().replace(/^(to|for)\s+/i, '')
      const raw = `send a message to ${who}`
      return SITUATIONS[0].respond(normalize(raw), { ...ctx, raw })
    },
    respond: (text, ctx) => {
      if (/\b(my )?(public )?key\b/.test(text) && /\b(send|share|give)\b.*\b(my|our) (public )?key\b/.test(text)) return null // "share my key" → topic
      const who = extractRecipient(ctx.raw, text)
      if (!who && /^how\b/.test(text)) return null // "how do I encrypt?" is a how-to question → topic
      if (NO_KEY.test(text)) return null // "send to Bob, he has no pgp" → no-key-recipient
      const mine = ctx.entries.some((entry) => entry.hasSecret)
      const tail = mine ? [] : [t('Tip: create your own key too, so they can answer you and you can sign.')]
      if (!who) {
        const contacts = ctx.entries.filter((entry) => entry.canEncrypt && !entry.hasSecret)
        return {
          ask: 'recipient',
          blocks: [
            t('To send a secret you need the recipient\'s public key. Then Encrypt does the rest.'),
            t(contacts.length ? `You have ${contacts.length} contact(s) ready. Who is it for?` : 'You have no contact keys yet: import theirs, or tell me their email and I will look it up.'),
            ...tail
          ],
          actions: [
            ...contacts.slice(0, 4).map((entry) => go('encrypt', `To ${entry.name}`, 'person', { recipientId: entry.id })),
            ...(contacts.length ? [] : [{ label: 'Import their key', icon: 'content_paste', type: 'import', args: { text: '' } }, { label: 'Search keyserver', icon: 'travel_explore', type: 'import', args: { text: '', keyserver: true } }]),
            ...(contacts.length ? [go('encrypt', 'Open Encrypt', 'lock')] : [PASSWORD_ACTION])
          ]
        }
      }
      const { match, candidates } = resolveRef(ctx.entries, who)
      if (match && match.canEncrypt) {
        return {
          blocks: [t(`Found ${shortLabel(match)} in your keyring. I\'ll preselect it in Encrypt.`), ...tail],
          actions: [go('encrypt', `Encrypt to ${match.name}`, 'lock', { recipientId: match.id }), { label: 'Show key', icon: 'person', type: 'say', args: { text: `show 0x${match.id}` } }],
          primary: 0
        }
      }
      if (match) {
        return {
          blocks: [warn(`${shortLabel(match)} is in your keyring but can't be used for encryption (${match.revoked ? 'revoked' : match.expired ? 'expired' : 'no encryption subkey'}). Ask them for an updated key.`)],
          actions: [{ label: `Search keyserver for ${match.email || who}`, icon: 'travel_explore', type: 'import', args: { text: match.email || who, keyserver: true } }]
        }
      }
      if (candidates.length > 1) {
        return {
          blocks: [t(`Several keys match "${who}". Pick one:`)],
          actions: candidates.filter((entry) => entry.canEncrypt).slice(0, 5).map((entry) => go('encrypt', shortLabel(entry), 'person', { recipientId: entry.id }))
        }
      }
      const isEmail = EMAIL.test(who)
      return {
        blocks: [
          t(`I don't have a key for "${who}" in this browser.`),
          t(isEmail
            ? 'You can search keys.openpgp.org for it (the keyserver will see the email), or paste a key they sent you.'
            : 'Ask them for their public key and import it, or search the keyserver by their email.'),
          t('They have no key at all? Encrypt with a password instead, and give them the password over another channel.'),
          ...tail
        ],
        actions: [
          { label: isEmail ? `Search keyserver for ${who}` : 'Search keyserver', icon: 'travel_explore', type: 'import', args: { text: isEmail ? who : '', keyserver: true } },
          { label: 'Paste their key', icon: 'content_paste', type: 'import', args: { text: '' } },
          PASSWORD_ACTION
        ]
      }
    }
  },
  {
    id: 'received-message',
    test: (text) =>
      /\b(got|received|receive|have|someone sent me|sent me|i've got|there's)\b.*\b(encrypted|pgp|secret)?\s*(message|email|text|file|block)\b/.test(text) &&
      !/\b(public )?key\b/.test(text) && !/\bsign(ed|ature)\b/.test(text),
    respond: (text, ctx) => {
      const mine = ctx.entries.filter((entry) => entry.hasSecret)
      if (!mine.length) {
        return {
          blocks: [
            warn('You have no secret key in this browser, so you can\'t decrypt messages here.'),
            t('If the message was sent to a key you have elsewhere, restore your backup or import your secret key first.')
          ],
          actions: [go('keyring', 'Restore / import', 'vpn_key'), go('decrypt', 'Open Decrypt anyway', 'lock_open')]
        }
      }
      return {
        blocks: [t('Open Decrypt and paste the -----BEGIN PGP MESSAGE----- block (or drop the file). Your matching key is selected automatically.'), t('Shortcut: paste the block straight into this prompt.')],
        actions: [go('decrypt', 'Open Decrypt', 'lock_open')],
        primary: 0
      }
    }
  },
  {
    id: 'received-key',
    test: (text) =>
      /\b(got|received|someone sent me|sent me|have|gave me|here is|here's)\b.*\b(their|his|her|a|the|public)?\s*(public )?key\b/.test(text) &&
      !/\b(my|lost|forgot)\b/.test(text),
    respond: () => ({
      blocks: [t('Import it: paste the -----BEGIN PGP PUBLIC KEY BLOCK----- text or load the .asc file. Then compare its fingerprint with the owner before relying on it.')],
      actions: [{ label: 'Import key', icon: 'content_paste', type: 'import', args: { text: '' } }],
      primary: 0
    })
  },
  {
    id: 'new-user',
    test: (text) =>
      /\b(i'?m|i am) new\b|\bfirst time\b|\bget(ting)? started\b|\bset (me )?up\b|\bdon'?t have (a |any )?(key|keys)\b|\bno keys?\b|\bwhere do i start\b|\bbeginner\b/.test(text),
    respond: (text, ctx) => {
      if (THIRD_PERSON.test(text) || /\bpassword\b/.test(text)) return null // "they have no key" → no-key-recipient
      const mine = ctx.entries.filter((entry) => entry.hasSecret)
      if (mine.length) {
        return {
          blocks: [t(`You already have ${mine.length} identity key(s): ${mine.map(shortLabel).join(', ')}.`), t('Next steps: share your public key, import your contacts\' keys, back up.')],
          actions: [{ label: 'Copy my public key', icon: 'content_copy', type: 'copy', args: { id: (mine.find((entry) => entry.id === ctx.prefs.defaultSignerId) || mine[0]).id } }, { label: 'Import a contact', icon: 'content_paste', type: 'import', args: { text: '' } }, { label: 'Backup', icon: 'download', type: 'backup' }]
        }
      }
      return {
        blocks: [
          t('Welcome. Three steps to get going:'),
          { type: 'list', items: ['Create your key pair (Modern, 2 years, with a passphrase).', 'Share your public key with people who should write to you.', 'Import their public keys to write to them.'] },
          t('All of it stays in this browser, so make a backup afterwards.')
        ],
        actions: [go('generate', 'Create my key', 'add_moderator'), { label: 'What is PGP?', icon: 'chat', type: 'say', args: { text: 'what is pgp' } }],
        primary: 0
      }
    }
  },
  {
    id: 'prove-authorship',
    test: (text) => /\b(prove|show|confirm) (that )?(i|it was me|it'?s me|i wrote|i sent)\b|\bsign (a|my|this|the|some)\b|\bwant to sign\b|\bneed to sign\b/.test(text),
    respond: (text, ctx) => {
      if (!ctx.entries.some((entry) => entry.canSign)) {
        return { blocks: [warn('Signing needs your own secret key, and you have none usable yet.')], actions: [go('generate', 'Create my key', 'add_moderator')] }
      }
      return {
        blocks: [t('Use Sign: clear-signed for messages and posts, detached for files. Recipients verify it with your public key.')],
        actions: [go('sign', 'Open Sign', 'draw'), { label: 'Copy my public key', icon: 'content_copy', type: 'copy', args: { id: (ctx.entries.find((entry) => entry.id === ctx.prefs.defaultSignerId && entry.canSign) || ctx.entries.find((entry) => entry.canSign)).id } }],
        primary: 0
      }
    }
  },
  {
    id: 'check-authorship',
    test: (text) => /\b(is (this|it) (really )?from|who (signed|wrote|sent)|check (if|whether|a|the|this) .*sign|signed (message|file)|verify (a|this|the|if|whether|it|that)|was it changed|tampered|authentic)\b/.test(text),
    respond: () => ({
      blocks: [t('Use Verify: paste a clear-signed message, or a detached signature plus the original. The signer\'s public key must be in your keyring; if it\'s missing you can fetch it from the result.')],
      actions: [go('verify', 'Open Verify', 'verified')],
      primary: 0
    })
  },
  {
    id: 'move-keys',
    test: (text) => /\b(new|another|other|second|different) (computer|laptop|browser|device|pc|machine|phone)\b|\bmove (my )?keys\b|\btransfer (my )?keys\b|\bswitch(ing)? (browser|computer)\b/.test(text),
    respond: () => ({ topic: TOPIC_BY_ID['app-backup'] })
  },
  {
    id: 'no-key-recipient',
    test: (text) =>
      (THIRD_PERSON.test(text) && NO_KEY.test(text)) ||
      /\b(encrypt|send|lock|protect)\b.*\b(with|using) (a |just a |only a )?(password|passphrase|shared secret)\b/.test(text) ||
      /\b(without|no) (a |any )?(keys?|certificates?|pgp|gpg|public keys?)\b.*\b(encrypt|send|share|write)\b|\b(encrypt|send|share|write)\b.*\bwithout (a |any )?(keys?|certificates?|pgp|gpg)\b/.test(text),
    respond: (text, ctx) => {
      if (/\b(what is|what'?s|explain|how does)\b/.test(text)) return null // "what is symmetric encryption" → topic
      const mine = ctx.entries.some((entry) => entry.canSign)
      const saved = (ctx.secrets || []).filter((secret) => !secret.unsaved).length
      return {
        blocks: [
          t('No keys needed: lock the message with a password (OpenPGP symmetric encryption). I\'ll generate a strong one for you.'),
          { type: 'list', items: [
            'Encrypt opens in Password mode with a fresh password ready.',
            'Send the encrypted text (or link) as usual.',
            'Give them the password over a different channel: in person, by phone, or another messenger. Never in the same message.',
            'They open it here (Decrypt) or with gpg --decrypt.'
          ] },
          ...(mine ? [t('You have your own key, so you can also sign it.')] : []),
          ...(saved ? [t(`You have ${saved} saved password(s) in your vault; you can reuse one, but a new one per exchange is safer.`)] : [])
        ],
        actions: [PASSWORD_ACTION, { label: 'How do I share the password?', icon: 'chat', type: 'say', args: { text: 'how do i share the password safely' } }],
        primary: 0
      }
    }
  },
  {
    id: 'lost-key',
    test: (text) => /\b(lost|deleted|removed|can'?t find|missing|disappeared|gone)\b.*\bkeys?\b|\bkeys?\b.*\b(gone|disappeared|missing|deleted)\b/.test(text) && !/passphrase|password/.test(text),
    respond: () => ({
      blocks: [
        t('Keys live in this browser\'s localStorage. They disappear if site data was cleared, in a private window, or in another browser profile.'),
        { type: 'list', items: ['Just deleted it? Check for an Undo button in the notification.', 'Restore from a JSON backup (Keyring → Restore) or re-import the .asc file.', 'No backup of a secret key? It can\'t be recovered: create a new one and tell your contacts.'] }
      ],
      actions: [go('keyring', 'Open keyring', 'vpn_key'), go('generate', 'Create a new key', 'add_moderator')]
    })
  }
]

const TOUR_REQUEST = /\b(tour|walk ?me through|walkthrough|walk through|show me around|guide me|show me how|teach me|demo)\b/
const WHERE_REQUEST = /\b(where('?s| is| are| do i| can i)|show me (the|where)|highlight|point (to|at|me)|can'?t find|cannot find|how do i find)\b/

/** Exact layer for UI navigation requests ("give me a tour", "where is Backup?"). null when not one. */
export function navigationRequest(text) {
  if (TOUR_REQUEST.test(text)) {
    const tour = findTour(text.replace(TOUR_REQUEST, ' ')) || TOUR_BY_ID.basics
    return { id: 'tour', response: { blocks: [], actions: [], run: { type: 'tour', args: { id: tour.id } } } }
  }
  if (WHERE_REQUEST.test(text) && !/\bwhere (are|is) (my )?keys? (stored|saved|kept)\b/.test(text)) {
    const target = findTarget(text)
    if (target) return { id: 'where', response: { blocks: [], actions: [], run: { type: 'highlight', args: { target } } } }
  }
  return null
}
