// UI targets GHOST can highlight, and short guided tours built on them.
// Targets are located by existing classes and visible labels, so views need no extra markup:
//   sel      CSS selector, searched in the active view (scope 'main') or the whole app ('root')
//   text     optional visible text the matched element must have (exact, trimmed, case-insensitive)
//   closest  optional ancestor selector to highlight instead of the matched element
// Quasar buttons are matched through their label span (".q-btn .block"), because the button's own
// text also contains the icon ligature name.

const btn = (view, label, extra = {}) => ({ view, sel: '.q-btn .block', text: label, closest: '.q-btn', ...extra })
const frame = (view, step, extra = {}) => ({ view, sel: '.cp-frame__title .cp-step', text: String(step), closest: '.cp-frame', ...extra })

export const TARGETS = {
  // ---- global chrome
  rail: { label: 'Task rail', scope: 'root', sel: '.cp-rail', keywords: ['menu', 'rail', 'navigation', 'sidebar', 'tasks'] },
  'header.keys': { label: 'Key counter', scope: 'root', sel: '.header-chip', keywords: ['key count', 'counter', 'how many keys'] },
  'header.lock': { label: 'Lock button', scope: 'root', sel: '.cp-header__status .q-btn .block', textStarts: 'Lock', closest: '.q-btn', keywords: ['lock', 'lock button', 'lock all'] },
  'header.ghost': { label: 'GHOST', scope: 'root', sel: '.ghost-launcher', keywords: ['ghost', 'assistant', 'help button'] },
  'header.tagline': { label: 'Privacy promise', scope: 'root', sel: '.cp-header__tagline', keywords: ['tagline', 'promise'] },
  log: { label: 'Session log', scope: 'root', sel: '.cp-log', keywords: ['log', 'activity', 'session log', 'history'] },

  // ---- encrypt
  'encrypt.recipients': frame('encrypt', 1, { label: 'Recipients', keywords: ['recipient', 'recipients', 'who to', 'to field'] }),
  'encrypt.self': { view: 'encrypt', sel: '.q-checkbox', textIncludes: 'encrypt to me', label: 'Encrypt to me', keywords: ['encrypt to me', 'encrypt to self', 'copy to self'] },
  'encrypt.sign': { view: 'encrypt', sel: '.q-checkbox', textIncludes: 'sign the message', label: 'Sign toggle', keywords: ['sign toggle', 'sign checkbox', 'sign the message'] },
  'encrypt.message': frame('encrypt', 2, { label: 'Message box', keywords: ['message box', 'write', 'plaintext', 'text box'] }),
  'encrypt.button': btn('encrypt', 'Encrypt', { label: 'Encrypt button', keywords: ['encrypt button'] }),
  'encrypt.file': btn('encrypt', 'Load file', { label: 'Load file', keywords: ['attach', 'attachment', 'load file', 'encrypt file'] }),
  'encrypt.mode': { view: 'encrypt', sel: '[data-tour="encrypt-mode"]', label: 'Keys / Password switch', keywords: ['password mode', 'password switch', 'encryption method', 'mode switch', 'keys or password'] },
  'encrypt.password': { view: 'encrypt', sel: '[data-tour="encrypt-password"]', label: 'Password field', optional: 'Switch step 1 to "Password" to see it.', keywords: ['password field', 'generated password', 'shared password'] },
  'encrypt.sharepw': { view: 'encrypt', sel: '[data-tour="encrypt-share-password"]', label: 'Share the password', optional: 'This panel appears after you encrypt with a password.', keywords: ['share the password panel', 'save to vault'] },
  'encrypt.deliver': { view: 'encrypt', sel: '[data-tour="encrypt-deliver"]', label: 'Deliver as', keywords: ['deliver as', 'hide it', 'in a photo', 'in a sound', 'cover text', 'encrypt and hide'] },
  'encrypt.output': frame('encrypt', 3, { label: 'Encrypted output', optional: 'This panel appears after you encrypt something.', keywords: ['output', 'result', 'ciphertext'] }),
  'encrypt.link': btn('encrypt', 'Copy as link', { label: 'Copy as link', optional: 'Sharing buttons appear after you encrypt something.', keywords: ['copy as link', 'share link', 'link'] }),
  'encrypt.short': btn('encrypt', 'Short link', { label: 'Short link', optional: 'Sharing buttons appear after you encrypt something.', keywords: ['short link', 'short url', 'minify'] }),

  // ---- decrypt
  'decrypt.input': frame('decrypt', 1, { label: 'Encrypted message', keywords: ['paste message', 'encrypted message box', 'decrypt input'] }),
  'decrypt.key': frame('decrypt', 2, { label: 'Decryption key', optional: 'This step appears once a message is pasted.', keywords: ['decrypt with', 'which key'] }),
  'decrypt.output': frame('decrypt', 3, { label: 'Plaintext', optional: 'The plaintext appears after a successful decryption.', keywords: ['decrypted text', 'plaintext result'] }),

  // ---- hide
  'hide.carrier': frame('hide', 1, { label: 'Direction and carrier', keywords: ['carrier', 'hide or reveal', 'image audio text'] }),
  'hide.message': frame('hide', 2, { label: 'Message to hide', keywords: ['message to hide', 'what to hide'] }),
  'hide.cover': frame('hide', 3, { label: 'Cover file', keywords: ['cover image', 'cover file', 'cover text', 'carrier file'] }),
  'hide.stock': { view: 'hide', sel: '.stock-expander', label: 'Free carrier search (Search free…)', optional: 'Pick Image or Audio in step 1 to see it.', keywords: ['free image', 'free photo', 'free sound', 'stock', 'openverse', 'random photo'] },
  'hide.password': frame('hide', 4, { label: 'Hiding password', keywords: ['hiding password', 'stego password'] }),
  'hide.output': frame('hide', 5, { label: 'File with the hidden message', optional: 'This panel appears after you hide something.', keywords: ['hidden file', 'download png', 'download wav'] }),

  // ---- sign / verify
  'sign.identity': frame('sign', 1, { label: 'Identity & format', keywords: ['sign as', 'detached option', 'clearsign option', 'format'] }),
  'sign.message': frame('sign', 2, { label: 'Text to sign', keywords: ['text to sign'] }),
  'sign.output': frame('sign', 3, { label: 'Signature', optional: 'The signature appears after you sign.', keywords: ['signature output'] }),
  'verify.input': frame('verify', 1, { label: 'Signed input', keywords: ['paste signature', 'signed message box'] }),
  'verify.result': frame('verify', 2, { label: 'Verification result', optional: 'The result appears after verifying.', keywords: ['verification result'] }),

  // ---- keyring
  'keyring.search': { view: 'keyring', sel: '.toolbar-search', label: 'Search', keywords: ['search box', 'filter keys', 'find a key'] },
  'keyring.filters': { view: 'keyring', sel: '.cp-segmented', label: 'My keys / Contacts', keywords: ['filters', 'my keys', 'contacts tab'] },
  'keyring.list': { view: 'keyring', sel: '.cp-list', label: 'Key list', optional: 'The list appears once you have keys.', keywords: ['key list', 'list of keys'] },
  'keyring.import': btn('keyring', 'Import', { label: 'Import', keywords: ['import', 'import button', 'add key', 'paste key'] }),
  'keyring.keyserver': btn('keyring', 'Keyserver', { label: 'Keyserver search', keywords: ['keyserver', 'key server', 'search keyserver'] }),
  'keyring.new': btn('keyring', 'New key pair', { label: 'New key pair', keywords: ['new key button'] }),
  'keyring.backup': btn('keyring', 'Backup', { label: 'Backup', keywords: ['backup', 'back up', 'export keyring', 'backup button'] }),
  'keyring.restore': btn('keyring', 'Restore', { label: 'Restore', keywords: ['restore', 'restore button', 'load backup'] }),
  'keyring.secrets': { view: 'keyring', sel: '[data-tour="shared-secrets"]', label: 'Shared secrets', optional: 'This list appears once you have encrypted with a password.', keywords: ['shared secrets', 'saved passwords', 'password list', 'password vault'] },
  'keyring.saveall': btn('keyring', 'Save all', { label: 'Save all', optional: 'Shown only when some keys are not saved yet.', keywords: ['save all', 'unsaved'] }),

  // ---- generate
  'generate.identity': frame('generate', 1, { label: 'Name & email', keywords: ['name field', 'email field', 'user id field'] }),
  'generate.algorithm': frame('generate', 2, { label: 'Algorithm & lifetime', keywords: ['algorithm', 'curve', 'rsa', 'expiry', 'expiration', 'lifetime'] }),
  'generate.passphrase': frame('generate', 3, { label: 'Passphrase', keywords: ['passphrase', 'password field'] }),
  'generate.button': { view: 'generate', sel: '.q-btn .block', textStarts: 'Generate', closest: '.q-btn', label: 'Generate button', keywords: ['generate button', 'create button'] }
}

const step = (target, title, text) => ({ target, title, text })

export const TOURS = [
  {
    id: 'basics',
    title: 'First steps',
    keywords: ['first steps', 'basics', 'interface', 'around', 'app', 'everything', 'start', 'beginner', 'new'],
    steps: [
      step('rail', 'Tasks', 'Everything is organised by task. Alt+1 to Alt+6 jump between them.'),
      step('header.keys', 'Your keyring at a glance', 'How many keys this browser holds, and how many are yours (secret). Click it to open the keyring.'),
      step('generate.identity', 'Create your identity', 'Start here: a name and/or email become your key\'s user ID.'),
      step('generate.passphrase', 'Protect it', 'A passphrase encrypts your secret key at rest. It can\'t be recovered, so pick something memorable.'),
      step('keyring.backup', 'Back it up', 'Keys live only in this browser. Backup downloads them as JSON; keep that file safe.'),
      step('log', 'Session log', 'What happened in this session. Memory only, never secrets.'),
      step('header.ghost', 'That\'s me', 'Ask me anything, any time: Alt+0 or "?".')
    ]
  },
  {
    id: 'encrypt',
    title: 'Encrypt a message',
    keywords: ['encrypt', 'send', 'write', 'secret message', 'encryption'],
    steps: [
      step('encrypt.recipients', '1 · Recipients', 'Type a name, email or key ID. Only these people will be able to read the message. Unknown people can be searched on the keyserver from here.'),
      step('encrypt.self', 'Keep a copy for you', 'Adds your own key as a recipient, so you can read what you sent later.'),
      step('encrypt.sign', 'Optional signature', 'Signs with your key, so recipients also know it came from you.'),
      step('encrypt.message', '2 · Message', 'Write here. It is wiped 30 seconds after encrypting.'),
      step('encrypt.button', 'Encrypt', 'Enabled once you have recipients and text. Hover it to see what is missing.'),
      step('encrypt.output', '3 · Share', 'Copy the armored text, or share it as a link: the ciphertext travels after the #, which never reaches a server.')
    ]
  },
  {
    id: 'password',
    title: 'Encrypt with a password',
    keywords: ['password', 'symmetric', 'without keys', 'no keys', 'shared secret', 'password encryption'],
    steps: [
      step('encrypt.mode', 'Keys or password', 'No keys? Switch to "Password". It is the default when your keyring has no keys.'),
      step('encrypt.password', 'The password', 'A strong one is generated for you. Generate another, pick a saved one, or type your own.'),
      step('encrypt.message', 'Message', 'Write your message, then press Encrypt.'),
      step('encrypt.sharepw', 'Share it separately', 'Send the password over another channel than the message: in person, by phone, another messenger. Save it to your vault if you need it again.'),
      step('keyring.secrets', 'Your vault', 'Saved passwords live here, unencrypted in this browser. Delete them when the exchange is over.')
    ]
  },
  {
    id: 'decrypt',
    title: 'Decrypt a message',
    keywords: ['decrypt', 'read', 'received', 'open message', 'decryption'],
    steps: [
      step('decrypt.input', '1 · Paste or drop', 'Paste the -----BEGIN PGP MESSAGE----- block or drop the file. Pasting anywhere on the page also lands here.'),
      step('decrypt.key', '2 · Key', 'The message says which keys can open it; your matching secret key is picked for you.'),
      step('decrypt.output', '3 · Plaintext', 'Shown together with the signature status, if the sender signed it.')
    ]
  },
  {
    id: 'sign',
    title: 'Sign something',
    keywords: ['sign', 'signature', 'signing', 'prove'],
    steps: [
      step('sign.identity', '1 · Who and how', 'Choose your identity, then clear-signed (one block, readable) or detached (separate signature for files).'),
      step('sign.message', '2 · Text', 'The exact text you sign. Any change later breaks the signature.'),
      step('sign.output', '3 · Result', 'Copy it and send it along. Recipients verify it with your public key.')
    ]
  },
  {
    id: 'hide',
    title: 'Hide a message',
    keywords: ['hide', 'hiding', 'steganography', 'hidden', 'carrier'],
    steps: [
      step('encrypt.deliver', 'Quickest way', 'In Encrypt, "Deliver as" a photo, a sound or a cover text encrypts and hides in one step (or press Hide it under any result, then Random photo). The receiver just drops the file into Decrypt.'),
      step('hide.carrier', '1 · Direction and carrier', 'Hide or Reveal; then Image (PNG out), Audio (WAV out) or Text (invisible characters).'),
      step('hide.message', '2 · Message', 'Paste an encrypted PGP MESSAGE: hiding is not encryption.'),
      step('hide.cover', '3 · Cover', 'Drop your own image or sound (best), or write a cover text. The meter shows how much of it you use: keep it green.'),
      step('hide.stock', 'No file?', 'Search free CC0 photos and sounds, or take a random photo. They are cropped or trimmed so they no longer match the public original.'),
      step('hide.password', '4 · Hiding password', 'Optional. Without it, anyone with this tool can extract the (still encrypted) data.'),
      step('hide.output', '5 · Result', 'Download it and send it as a file: chat apps recompress photos and audio and wipe the message.')
    ]
  },
  {
    id: 'verify',
    title: 'Verify a signature',
    keywords: ['verify', 'check signature', 'verification', 'authentic'],
    steps: [
      step('verify.input', '1 · Signed input', 'Paste a clear-signed message, or a detached signature plus the exact original.'),
      step('verify.result', '2 · Result', 'Tells who signed and whether anything changed. Missing signer key? You can fetch it from here.')
    ]
  },
  {
    id: 'keyring',
    title: 'Manage your keys',
    keywords: ['keyring', 'keys', 'manage', 'contacts', 'import', 'backup', 'key management'],
    steps: [
      step('keyring.search', 'Find', 'Search by name, email, key ID or date.'),
      step('keyring.filters', 'Mine vs contacts', '"My keys" have a secret part; contacts are other people\'s public keys.'),
      step('keyring.list', 'Your keys', 'Click a key for details: fingerprint, export, default identity, delete.'),
      step('keyring.import', 'Import', 'Paste or load keys someone sent you.'),
      step('keyring.keyserver', 'Keyserver', 'Look up a public key on keys.openpgp.org. This is a network request: the server sees what you searched.'),
      step('keyring.backup', 'Backup', 'Download everything (secret keys included) as JSON.'),
      step('keyring.restore', 'Restore', 'Load a backup on this or another browser.')
    ]
  },
  {
    id: 'privacy',
    title: 'Privacy & security',
    keywords: ['privacy', 'security', 'safe', 'data', 'leave', 'network', 'secure'],
    steps: [
      step('header.tagline', 'The promise', 'All cryptography runs in this tab. Keys and plaintext never leave the browser.'),
      step('keyring.keyserver', 'Network #1: keyserver', 'Searching the keyserver sends your query (email or key ID) to keys.openpgp.org. Only when you click it.'),
      step('encrypt.short', 'Network #2: short link', 'Sends the decrypt link, which contains only ciphertext, to the codref minify service. One-shot, 72h.'),
      step('header.keys', 'Stored locally', 'Saved keys sit in this browser\'s localStorage. Secret keys stay passphrase-encrypted.'),
      step('log', 'Memory only', 'The log and this chat disappear when you close the tab.'),
      step('header.ghost', 'Questions?', 'Ask "what leaves my browser" or "where are my keys stored" for details.')
    ]
  }
]

export const TOUR_BY_ID = Object.fromEntries(TOURS.map((tour) => [tour.id, tour]))

/** Extra tour/highlight actions offered under knowledge topics. */
export const TOPIC_EXTRAS = {
  'app-overview': [{ label: 'Give me the tour', icon: 'tour', type: 'tour', args: { id: 'basics' } }],
  'app-encrypt': [{ label: 'Show me', icon: 'tour', type: 'tour', args: { id: 'encrypt' } }],
  'app-decrypt': [{ label: 'Show me', icon: 'tour', type: 'tour', args: { id: 'decrypt' } }],
  'app-sign': [{ label: 'Show me', icon: 'tour', type: 'tour', args: { id: 'sign' } }],
  'app-verify': [{ label: 'Show me', icon: 'tour', type: 'tour', args: { id: 'verify' } }],
  'app-hide': [{ label: 'Show me', icon: 'tour', type: 'tour', args: { id: 'hide' } }],
  'app-stock-carriers': [{ label: 'Where is it?', icon: 'my_location', type: 'highlight', args: { target: 'hide.stock' } }],
  'app-keyring': [{ label: 'Keyring tour', icon: 'tour', type: 'tour', args: { id: 'keyring' } }],
  'app-generate': [{ label: 'Show me', icon: 'tour', type: 'tour', args: { id: 'basics' } }],
  'app-password-encrypt': [{ label: 'Show me', icon: 'tour', type: 'tour', args: { id: 'password' } }],
  'pgp-symmetric': [{ label: 'Show me', icon: 'tour', type: 'tour', args: { id: 'password' } }],
  'app-shared-secrets': [{ label: 'Where are they?', icon: 'my_location', type: 'highlight', args: { target: 'keyring.secrets' } }],
  'app-backup': [{ label: 'Where is Backup?', icon: 'my_location', type: 'highlight', args: { target: 'keyring.backup' } }],
  'app-lock': [{ label: 'Where is Lock?', icon: 'my_location', type: 'highlight', args: { target: 'header.lock' } }],
  'app-shortcuts': [{ label: 'Show the rail', icon: 'my_location', type: 'highlight', args: { target: 'rail' } }],
  'sec-overview': [{ label: 'Privacy tour', icon: 'tour', type: 'tour', args: { id: 'privacy' } }],
  'sec-network': [{ label: 'Privacy tour', icon: 'tour', type: 'tour', args: { id: 'privacy' } }],
  'sec-storage': [{ label: 'Show the key counter', icon: 'my_location', type: 'highlight', args: { target: 'header.keys' } }],
  'sec-links': [{ label: 'Show sharing options', icon: 'my_location', type: 'highlight', args: { target: 'encrypt.output' } }],
  'pgp-keyserver': [{ label: 'Where is it?', icon: 'my_location', type: 'highlight', args: { target: 'keyring.keyserver' } }],
  'pgp-encrypt-self': [{ label: 'Where is it?', icon: 'my_location', type: 'highlight', args: { target: 'encrypt.self' } }],
  'pgp-algorithms': [{ label: 'Where do I choose?', icon: 'my_location', type: 'highlight', args: { target: 'generate.algorithm' } }],
  'pgp-passphrase': [{ label: 'Where do I set it?', icon: 'my_location', type: 'highlight', args: { target: 'generate.passphrase' } }],
  'pgp-expiry': [{ label: 'Where do I set it?', icon: 'my_location', type: 'highlight', args: { target: 'generate.algorithm' } }],
  'pgp-signature-types': [{ label: 'Where do I choose?', icon: 'my_location', type: 'highlight', args: { target: 'sign.identity' } }]
}

const words = (text) => ` ${text} `

/** Best tour for free text; null when nothing matches. */
export function findTour(text) {
  let best = null
  let bestScore = 0
  for (const tour of TOURS) {
    let score = 0
    if (text.includes(tour.id)) score += 3
    for (const keyword of tour.keywords) if (words(text).includes(` ${keyword} `) || (keyword.includes(' ') && text.includes(keyword))) score += keyword.includes(' ') ? 3 : 2
    if (score > bestScore) {
      best = tour
      bestScore = score
    }
  }
  return best
}

/** Best highlight target for free text; null when nothing matches. */
export function findTarget(text) {
  let best = null
  let bestScore = 0
  for (const [id, target] of Object.entries(TARGETS)) {
    let score = 0
    for (const keyword of target.keywords || []) {
      if (words(text).includes(` ${keyword} `) || (keyword.includes(' ') && text.includes(keyword))) score += keyword.split(' ').length * 2
    }
    if (text.includes(target.label.toLowerCase())) score += 3
    if (score > bestScore) {
      best = id
      bestScore = score
    }
  }
  return best
}
