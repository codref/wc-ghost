// Static knowledge base for the local assistant.
// Every answer is plain text (rendered with text interpolation, never v-html).
// Blocks: { type: 'text' | 'list' | 'kv' | 'warn', ... }
// Actions: { label, icon, type, args } — executed by the host app, never here.

const go = (view, label, icon = 'arrow_forward', payload) => ({ label, icon, type: 'navigate', args: { view, payload } })
const say = (text, label = text) => ({ label, icon: 'chat', type: 'say', args: { text } })
const t = (text) => ({ type: 'text', text })
const list = (...items) => ({ type: 'list', items })
const warn = (text) => ({ type: 'warn', text })
const kv = (...rows) => ({ type: 'kv', rows })

export const TOPICS = [
  // ---------------------------------------------------------------- security
  {
    id: 'sec-overview',
    group: 'security',
    title: 'How this tool keeps you safe',
    keywords: [['safe', 3], ['secure', 3], ['security', 3], ['trust this', 3], ['privacy', 3], ['private', 1], ['how does it work', 2], ['risk', 2], ['client side', 3], ['server', 2]],
    patterns: [/\b(is|are) (it|this|you|wc.?pgp) (safe|secure)/, /\bcan i trust\b/],
    answer: [
      t('Everything cryptographic happens inside this browser tab, using the OpenPGP.js library bundled with the page.'),
      list(
        'Keys are generated, stored and used locally. The server only delivered the page.',
        'Encryption, decryption, signing and verification never call a server.',
        'Secret keys protected by a passphrase stay encrypted at rest; unlocked copies live in memory only.',
        'Only a few optional features talk to the network: keyserver search, short links and the free carrier search in Hide. Ask "what leaves my browser" for details.'
      )
    ],
    related: ['sec-network', 'sec-storage', 'sec-threats']
  },
  {
    id: 'sec-network',
    group: 'security',
    title: 'What leaves the browser',
    keywords: [['leave', 4], ['leaves', 4], ['sent', 2], ['send to server', 4], ['network', 3], ['upload', 3], ['tracking', 3], ['analytics', 3], ['telemetry', 3], ['data', 1], ['request', 2], ['phone home', 4], ['internet', 2], ['offline', 2]],
    patterns: [/\bwhat (data|information|info)?\s*(leaves|goes|is sent|gets sent)/, /\b(do|does) (you|it|this) (send|upload|collect|track)/],
    answer: [
      t('Short answer: your keys and your plaintext never leave this browser. Only these optional actions use the network:'),
      kv(
        ['Keyserver search', 'A GET to keys.openpgp.org containing the email or key ID you typed. Their server learns you looked it up.'],
        ['Short link', 'A POST of the decrypt link to the codref minify service. The link carries ciphertext only; it is one-shot and expires after 72h.'],
        ['Copy as link', 'Nothing is sent: the ciphertext sits after the # of the URL, and browsers never send that part to the server.'],
        ['Free carrier search (Hide)', 'Your search words go to api.openverse.org; a picked file or a random photo is downloaded from its host (Flickr, Wikimedia, Freesound, picsum.photos…). No cookies, no referrer, nothing about your message.']
      ),
      t('No analytics, no telemetry. Fonts and assets are bundled into the page. This assistant is a set of local rules: no AI service, no network.'),
      t('Once the page is loaded you can go offline and everything except those features keeps working. Hiding itself (image, audio, text) is fully local.')
    ],
    related: ['sec-links', 'sec-storage', 'sec-assistant']
  },
  {
    id: 'sec-storage',
    group: 'security',
    title: 'Where keys are stored',
    keywords: [['stored', 4], ['store', 3], ['storage', 4], ['localstorage', 5], ['where are my keys', 5], ['saved', 2], ['persist', 3], ['cookie', 2], ['clear data', 3], ['memory', 2]],
    patterns: [/\bwhere (are|do|is).*(key|stored|saved|kept)/],
    answer: [
      kv(
        ['Saved keys', 'localStorage of this site, in this browser profile only (entries stored-keys.public / stored-keys.private).'],
        ['Secret keys', 'Stored exactly as armored: if you set a passphrase they are encrypted with it.'],
        ['Unlocked keys', 'Kept in memory after you type the passphrase, until you press Lock or close the tab.'],
        ['Activity log & this chat', 'Memory only, gone when the page closes. They never contain secrets.'],
        ['Preferences', 'localStorage (wc-pgp.prefs): theme, default identity, toggles.'],
        ['Saved passwords', 'Passwords for password encryption you chose to save: localStorage (stored-secrets.symmetric), NOT encrypted. Unsaved ones live in memory until the tab closes.']
      ),
      warn('Clearing site data, private windows and some browser cleaners wipe localStorage. Keep a backup of your secret keys.')
    ],
    actions: [{ label: 'Backup now', icon: 'download', type: 'backup' }],
    related: ['app-backup', 'pgp-passphrase', 'app-shared-secrets']
  },
  {
    id: 'sec-links',
    group: 'security',
    title: 'Decrypt links and short URLs',
    keywords: [['link', 3], ['url', 3], ['short link', 5], ['short url', 5], ['minify', 4], ['share', 2], ['hash', 2], ['fragment', 3]],
    patterns: [/\b(copy as|decrypt|share|short) (link|url)/],
    answer: [
      t('After encrypting you can share the result three ways:'),
      list(
        'Paste the armored text into any email or chat.',
        'Copy as link: the ciphertext is placed after #decryptMessage= in the URL. Opening it loads this tool with the message ready to decrypt. The part after # is never sent to any server.',
        'Short link: the long link is sent to the codref minify service, which returns a one-shot URL valid for 72h. The service sees ciphertext only and cannot read it.'
      ),
      t('Whoever holds the link still needs the matching secret key and its passphrase to read the message.')
    ],
    related: ['sec-network', 'app-encrypt']
  },
  {
    id: 'sec-threats',
    group: 'security',
    title: 'What this tool cannot protect you from',
    keywords: [['threat', 4], ['attack', 3], ['hacker', 3], ['malware', 4], ['extension', 3], ['xss', 4], ['compromised computer', 4], ['shared computer', 4], ['limits', 2], ['weakness', 3], ['dangerous', 2]],
    patterns: [/\bwhat (can|could) go wrong/, /\bthreat model/],
    answer: [
      t('A browser tool is only as safe as the device and the page that runs it. It cannot protect you from:'),
      list(
        'Malware or keyloggers on your computer, or malicious browser extensions that can read the page.',
        'A compromised copy of this page. Use it only from a source you trust.',
        'Other people who use the same browser profile: they can read your saved keys, so use a passphrase.',
        'Someone looking at your screen. The text you type in Encrypt is wiped 30 seconds after encrypting, but anything on screen can be seen.',
        'Losing your keys: clearing browser data deletes them. Back up.'
      ),
      t('For high-risk use, prefer a dedicated device, a hardware token and a native tool such as GnuPG.')
    ],
    related: ['sec-storage', 'pgp-passphrase', 'pgp-trust']
  },
  {
    id: 'sec-assistant',
    group: 'security',
    title: 'About GHOST (this assistant)',
    keywords: [['ghost', 4], ['who are you', 5], ['what are you', 5], ['assistant', 3], ['ai', 2], ['chatgpt', 3], ['llm', 3], ['bot', 2]],
    patterns: [/\b(who|what) are you\b/, /\bare you (an? )?(ai|bot|human)/],
    answer: [
      t('I am GHOST, a small set of keyword rules running in this page. No AI model and no network: what you type stays in this tab and is forgotten when you close it.'),
      t('I can explain PGP and this tool, take you to the right screen, check your keyring for problems and run commands on it. Type "help" to see the commands.')
    ],
    actions: [say('help', 'Show commands'), say('status', 'Check my keyring')],
    related: ['sec-network']
  },

  // ---------------------------------------------------------------- PGP basics
  {
    id: 'pgp-what',
    group: 'pgp',
    title: 'What is PGP?',
    keywords: [['pgp', 2], ['openpgp', 3], ['gpg', 2], ['gnupg', 2], ['what is pgp', 6], ['explain pgp', 5], ['pretty good privacy', 5]],
    patterns: [/\bwhat('?s| is) (pgp|openpgp|gpg)\b/],
    answer: [
      t('PGP ("Pretty Good Privacy") was created by Phil Zimmermann in 1991. Today it is an open standard, OpenPGP (RFC 4880 and its successor RFC 9580), implemented by GnuPG, OpenPGP.js (used here) and many others.'),
      t('It does two things:'),
      list(
        'Encryption: only the holders of the right secret keys can read a message.',
        'Signatures: anyone can check that a message comes from a given key and was not modified.'
      ),
      t('It uses public-key cryptography. You publish a public key and keep the matching secret key to yourself.')
    ],
    related: ['pgp-why', 'pgp-keypair', 'pgp-sign-vs-encrypt']
  },
  {
    id: 'pgp-why',
    group: 'pgp',
    title: 'Why PGP is still used',
    keywords: [['why', 1], ['still used', 5], ['still relevant', 5], ['old', 2], ['obsolete', 4], ['signal', 2], ['alternative', 3], ['why use', 4]],
    patterns: [/\bwhy (is|would|should|do).*(pgp|still)/, /\bis pgp (dead|obsolete|outdated)/],
    answer: [
      t('PGP is old but still widely used, because it:'),
      list(
        'Works without any central provider or account: it is just keys and text, over any channel (email, chat, files, paper).',
        'Is an open standard with many interoperable implementations.',
        'Signs software releases, Linux packages, git commits and security advisories.',
        'Lets security teams and journalists publish a key and receive encrypted reports.'
      ),
      t('Limits: no forward secrecy, metadata such as who wrote to whom is not hidden, and key management is manual. For everyday chat a messenger like Signal is easier. PGP shines for files, email, signatures and asynchronous contact.')
    ],
    related: ['pgp-what', 'pgp-trust']
  },
  {
    id: 'pgp-keypair',
    group: 'pgp',
    title: 'Public key vs secret key',
    keywords: [['public key', 4], ['private key', 4], ['secret key', 4], ['key pair', 4], ['keypair', 4], ['difference', 2], ['which key', 3], ['share my key', 3]],
    patterns: [/\b(public|private|secret) (vs\.?|versus|or|and) (public|private|secret)/, /\bdifference between.*key/],
    answer: [
      kv(
        ['Public key', 'Share it freely. Others use it to encrypt messages to you and to verify your signatures.'],
        ['Secret (private) key', 'Never share it. You use it to decrypt messages sent to you and to sign. Protect it with a passphrase.']
      ),
      t('They are created together as a key pair. Losing the secret key means you can no longer read messages encrypted to it; leaking it means someone else can.'),
      t('In the keyring, "My keys" have a secret part; "Contacts" are public keys of other people.')
    ],
    actions: [go('keyring', 'Open keyring', 'vpn_key')],
    related: ['pgp-passphrase', 'pgp-fingerprint', 'pgp-subkeys']
  },
  {
    id: 'pgp-fingerprint',
    group: 'pgp',
    title: 'Fingerprint vs key ID',
    keywords: [['fingerprint', 5], ['key id', 5], ['keyid', 5], ['0x', 2], ['identify', 2], ['hex', 2]],
    patterns: [/\bwhat('?s| is) (a |the )?(fingerprint|key ?id)/],
    answer: [
      kv(
        ['Fingerprint', '40 hex characters (SHA-1, v4 keys) uniquely identifying a key. Compare it to make sure a key really belongs to someone.'],
        ['Key ID', 'The last 16 hex characters of the fingerprint (shown as 0x…). Handy as a label, but too short to prove identity: fake keys with the same short ID exist.']
      ),
      t('Before trusting a contact key, compare the full fingerprint with its owner over another channel: in person, on a call, or on their website.')
    ],
    related: ['pgp-trust', 'pgp-keyserver']
  },
  {
    id: 'pgp-userid',
    group: 'pgp',
    title: 'User IDs',
    keywords: [['user id', 5], ['userid', 5], ['uid', 4], ['name and email', 3], ['identity', 2], ['comment field', 3]],
    patterns: [/\bwhat('?s| is) (a |the )?user ?id/],
    answer: [
      t('A user ID is the label attached to a key, usually "Name (comment) <email>". A key can carry several.'),
      t('Anyone can create a key with any name and email, so a user ID proves nothing on its own: the fingerprint is what you verify.'),
      t('In New key, the name or email is required and the comment is optional.')
    ],
    related: ['pgp-fingerprint', 'app-generate']
  },
  {
    id: 'pgp-passphrase',
    group: 'pgp',
    title: 'Passphrases',
    keywords: [['passphrase', 5], ['password', 4], ['unlock', 3], ['strong', 2], ['protect', 2], ['no passphrase', 5], ['unprotected', 4]],
    patterns: [/\b(should|do) i (need|use|set) a (passphrase|password)/],
    answer: [
      t('The passphrase encrypts your secret key where it is stored. Without it, anyone who can read this browser\'s storage or a backup file can use your key.'),
      list(
        'Use several random words (4-6) or a long sentence: easier to remember and stronger than a short complex password.',
        'It cannot be recovered or reset. Forget it and the secret key is unusable.',
        'Unlocked keys stay in memory until you press Lock or close the tab.'
      )
    ],
    related: ['situation-lost-passphrase', 'app-lock', 'sec-storage']
  },
  {
    id: 'pgp-expiry',
    group: 'pgp',
    title: 'Expiry and revocation',
    keywords: [['expire', 5], ['expiry', 5], ['expiration', 5], ['expired', 4], ['revoke', 5], ['revocation', 5], ['revoked', 4], ['valid', 1]],
    patterns: [/\b(should|does) (my )?key expire/],
    answer: [
      kv(
        ['Expiry', 'A date after which others should stop encrypting to the key. It is a safety net if you lose the key. The owner can extend it, so 1-2 years is a sensible default.'],
        ['Revocation', 'A signed statement that a key must no longer be used: for example after a leak. Others learn it when they import the updated key.']
      ),
      t('This tool marks expired and revoked keys and won\'t encrypt to them. It cannot create revocation certificates or extend expiry yet; use GnuPG for that.')
    ],
    related: ['situation-compromised', 'app-generate']
  },
  {
    id: 'pgp-algorithms',
    group: 'pgp',
    title: 'Algorithms: ECC vs RSA',
    keywords: [['algorithm', 4], ['rsa', 4], ['ecc', 4], ['curve', 4], ['curve25519', 5], ['ed25519', 5], ['nist', 3], ['brainpool', 3], ['key size', 4], ['bits', 2], ['4096', 3], ['2048', 3], ['which algorithm', 5]],
    patterns: [/\b(rsa|ecc|curve25519) (or|vs\.?|versus)/],
    answer: [
      kv(
        ['Modern (recommended)', 'curve25519 / ed25519: small, fast, strong. Supported by every modern OpenPGP tool.'],
        ['Compatible', 'RSA 3072: for very old software. RSA 2048 still works but is at the low end; 4096 is slower with little practical gain.'],
        ['"Unsafe" curves', 'NIST P-256/384/521 and brainpool 256/384 are flagged because of doubts about how their parameters were chosen, not because they are known to be broken.']
      )
    ],
    actions: [go('generate', 'Create a modern key', 'add_moderator')],
    related: ['app-generate']
  },
  {
    id: 'pgp-subkeys',
    group: 'pgp',
    title: 'Primary key and subkeys',
    keywords: [['subkey', 5], ['subkeys', 5], ['primary key', 5], ['master key', 5]],
    patterns: [],
    answer: [
      t('An OpenPGP key is a bundle: a primary key (certifies and signs) plus subkeys, usually one for encryption.'),
      t('That is why a message can name a key ID you don\'t see in your list: it belongs to the encryption subkey. This tool resolves subkeys for you automatically.')
    ],
    related: ['pgp-fingerprint']
  },
  {
    id: 'pgp-armor',
    group: 'pgp',
    title: 'ASCII armor (the -----BEGIN PGP----- blocks)',
    keywords: [['armor', 5], ['armour', 5], ['begin pgp', 5], ['asc', 3], ['block', 2], ['base64', 3], ['.asc', 4], ['.gpg', 3]],
    patterns: [/-{2,}begin/],
    answer: [
      t('Armor is a text encoding of binary OpenPGP data, framed by -----BEGIN PGP …----- lines so it survives email and chat.'),
      kv(
        ['PGP MESSAGE', 'Encrypted message → Decrypt'],
        ['PGP SIGNED MESSAGE', 'Clear-signed text → Verify'],
        ['PGP SIGNATURE', 'Detached signature → Verify (with the original)'],
        ['PGP PUBLIC KEY BLOCK', 'Someone\'s public key → Import'],
        ['PGP PRIVATE KEY BLOCK', 'A secret key! Handle with care → Import']
      ),
      t('Paste or drop any of these anywhere on the page (outside text boxes) and it gets routed automatically.')
    ],
    related: ['app-routing']
  },
  {
    id: 'pgp-sign-vs-encrypt',
    group: 'pgp',
    title: 'Signing vs encrypting',
    keywords: [['sign or encrypt', 6], ['signing', 3], ['encrypting', 3], ['signature', 2], ['difference', 1], ['both', 2], ['integrity', 3], ['authenticity', 3], ['confidential', 3]],
    patterns: [/\b(sign|signing) (vs\.?|versus|or|and) (encrypt|encrypting)/, /\b(encrypt|encrypting) (vs\.?|versus|or|and) (sign|signing)/],
    answer: [
      kv(
        ['Encrypt', 'Confidentiality: uses the recipient\'s public key. Only they can read it.'],
        ['Sign', 'Authenticity and integrity: uses your secret key. Everyone can read it and check it\'s from you and unchanged.'],
        ['Both', 'In Encrypt, tick "Sign the message": the recipient knows it\'s secret AND from you.']
      )
    ],
    actions: [go('encrypt', 'Encrypt', 'lock'), go('sign', 'Sign', 'draw')],
    related: ['pgp-signature-types', 'app-encrypt', 'app-sign']
  },
  {
    id: 'pgp-signature-types',
    group: 'pgp',
    title: 'Clear-signed vs detached signatures',
    keywords: [['detached', 5], ['clearsign', 5], ['clear signed', 5], ['clear-signed', 5], ['inline signature', 4], ['.sig', 4]],
    patterns: [],
    answer: [
      kv(
        ['Clear-signed', 'The text and its signature in one block. Readable as-is; good for emails and posts.'],
        ['Detached', 'A separate signature block; the original text or file stays untouched. Needed for files and releases. The verifier needs both.']
      )
    ],
    actions: [go('sign', 'Sign', 'draw'), go('verify', 'Verify', 'verified')],
    related: ['app-sign', 'app-verify']
  },
  {
    id: 'pgp-keyserver',
    group: 'pgp',
    title: 'Keyservers',
    keywords: [['keyserver', 5], ['key server', 5], ['keys.openpgp.org', 6], ['find key', 4], ['look up', 3], ['lookup', 3], ['search key', 4], ['publish key', 4]],
    patterns: [/\b(find|search|look ?up).*(public )?key/],
    answer: [
      t('A keyserver is a public directory of public keys. This tool searches keys.openpgp.org by email or by key ID/fingerprint.'),
      list(
        'keys.openpgp.org only returns user IDs whose email was verified by the owner.',
        'The server learns what you searched for.',
        'A key from a keyserver is a lead, not proof: verify the fingerprint with its owner.'
      )
    ],
    actions: [{ label: 'Search keyserver', icon: 'travel_explore', type: 'import', args: { text: '', keyserver: true } }],
    related: ['pgp-fingerprint', 'sec-network']
  },
  {
    id: 'pgp-trust',
    group: 'pgp',
    title: 'Trusting a key',
    keywords: [['trust', 4], ['verify key', 5], ['authentic', 3], ['fake key', 5], ['impersonate', 4], ['web of trust', 6], ['really theirs', 5], ['mitm', 4], ['man in the middle', 5]],
    patterns: [/\bhow (do|can) i (know|be sure|check).*(key|real|theirs|belongs)/],
    answer: [
      t('Encryption is only as good as the key you encrypt to. Anyone can publish a key with your friend\'s name on it.'),
      list(
        'Get the fingerprint from the person through a different channel: in person, a call, a business card, their website.',
        'Compare all 40 characters with the fingerprint shown in the key details drawer.',
        'The "web of trust" (people signing each other\'s keys) is the classic PGP answer. This tool doesn\'t manage certifications.'
      )
    ],
    related: ['pgp-fingerprint', 'pgp-keyserver']
  },
  {
    id: 'pgp-encrypt-self',
    group: 'pgp',
    title: 'Encrypt to self',
    keywords: [['encrypt to self', 6], ['encrypt to me', 6], ['read my own', 5], ['sent messages', 4], ['also encrypt', 4]],
    patterns: [/\bcan'?t (read|decrypt) (my own|what i sent)/],
    answer: [
      t('A message is encrypted only to the keys you choose. If you are not among them, you can\'t read your own sent message later.'),
      t('"Also encrypt to me" in Encrypt (on by default) adds your own key as an extra recipient. It requires one of your keys to be able to encrypt.')
    ],
    actions: [go('encrypt', 'Open Encrypt', 'lock')],
    related: ['app-encrypt', 'app-default-identity']
  },
  {
    id: 'pgp-symmetric',
    group: 'pgp',
    title: 'Password (symmetric) encryption',
    keywords: [['symmetric', 6], ['password encryption', 6], ['encrypt with a password', 6], ['shared secret', 5], ['without keys', 4], ['no keys', 3], ['passphrase only', 4], ['gpg -c', 6], ['conventional encryption', 5]],
    patterns: [/(symmetric|symmetrical)/, /encrypt(ed|ion)? (with|using|by) (a |just a )?(password|passphrase|shared secret)/],
    answer: [
      t('OpenPGP can lock a message with a password instead of public keys (symmetric encryption, like "gpg -c"). No keys are needed on either side.'),
      kv(
        ['How it works', 'A key is derived from the password (salted and iterated) and encrypts the message. The same password opens it.'],
        ['Who can read it', 'Anyone who has the message AND the password. Nothing ties it to a person.'],
        ['Strength', 'Only as strong as the password. The generated ones here have about 120 bits: not guessable. Short words can be cracked offline.'],
        ['Recipient', 'Any OpenPGP tool opens it: this page (Decrypt), or gpg --decrypt.']
      ),
      t('Use it for a one-off exchange with someone who has no PGP keys. For people you write to often, public keys are better: there is no secret to pass around.'),
      warn('The password must reach the recipient over a different channel than the message.')
    ],
    actions: [go('encrypt', 'Encrypt with a password', 'password', { mode: 'password' })],
    related: ['pgp-share-password', 'app-password-encrypt', 'pgp-keypair']
  },
  {
    id: 'pgp-share-password',
    group: 'pgp',
    title: 'Sharing the password safely',
    keywords: [['share the password', 6], ['send the password', 6], ['give the password', 6], ['password safely', 5], ['tell them the password', 5], ['out of band', 5], ['different channel', 5]],
    patterns: [/(how|where|can|should) .*(send|share|give|tell|pass|deliver) .*(password|passphrase|secret)/],
    answer: [
      t('Whoever gets the message and the password together can read it, so keep them apart:'),
      list(
        'Use a different channel than the message: email the message, then say the password in person, on a phone call, or in another messenger (for example Signal).',
        'Never put the password in the same email or chat, or next to the decrypt link. The link never contains it.',
        'Read it out by voice when you can: base32 groups like K7QD-M2XA avoid 0/O and 1/I confusion.',
        'Use a new password for each message (the generator makes one every time), and delete it from your vault when no longer needed.',
        'Writing to them often? Ask them to create a key pair: then there is no shared secret at all.'
      )
    ],
    actions: [go('keyring', 'My saved passwords', 'vpn_key')],
    related: ['pgp-symmetric', 'app-shared-secrets', 'sec-links']
  },

  // ---------------------------------------------------------------- the app
  {
    id: 'pgp-stego',
    group: 'pgp',
    title: 'Is hiding (steganography) secure?',
    keywords: [['steganography', 5], ['stego', 5], ['is hiding safe', 6], ['is hiding secure', 6], ['can they detect', 5], ['detect hidden', 6], ['hiding vs encryption', 6], ['why hide', 5], ['deniability', 5], ['notice', 3], ['spot', 3], ['altered', 3]],
    patterns: [/(is|are).*hid(e|ing|den).*(safe|secure|detectable|enough)/, /can (they|someone|anyone|police|my boss).*(detect|find|see|notice).*hidden/],
    answer: [
      t('Encryption hides what you say; hiding (steganography) hides that you are saying anything. They protect different things, so use both: encrypt, then hide.'),
      list(
        'The hiding password scatters the data with a key and seals it with AES-GCM: without it, the extracted bits look like noise, not like a PGP message.',
        'Pixels and samples move by ±1 at random, which defeats the classic statistical detectors. Using a small share of the carrier (the meter stays green, under 10%) helps more.',
        'It fools a casual look and simple filters. A forensic analyst with good tools, or with the original file, can still notice that something was changed.',
        'Text mode (invisible characters) is weak: anyone who looks for those characters finds them, and many platforms strip them.'
      ),
      warn('Never hide unencrypted secrets: if the carrier is ever examined, only encryption still protects the content.')
    ],
    actions: [go('hide', 'Open Hide', 'blur_on'), go('encrypt', 'Encrypt first', 'lock')],
    related: ['app-hide', 'app-stock-carriers', 'pgp-sign-vs-encrypt']
  },
  {
    id: 'app-overview',
    group: 'app',
    title: 'How ONLINE PGP works',
    keywords: [['how to use', 5], ['how do i use', 5], ['tutorial', 4], ['guide', 3], ['getting started', 5], ['steps', 3], ['walkthrough', 4], ['overview', 3], ['tour', 3], ['features', 3]],
    patterns: [/\bhow (does|do) (this|it|wc.?pgp|online.?pgp) work/, /\bwhat can (i|you|this) do/],
    answer: [
      t('The left rail is organised by task:'),
      kv(
        ['1 Encrypt', 'Pick recipients, write, encrypt, then share as text or link.'],
        ['2 Decrypt', 'Paste a PGP MESSAGE; the right secret key is picked automatically.'],
        ['3 Sign', 'Prove you wrote something: clear-signed or detached.'],
        ['4 Verify', 'Check who signed something and that nothing changed.'],
        ['5 Hide', 'Tuck a message inside an image, a sound or a text (steganography).'],
        ['6 Keyring', 'Your identities and your contacts\' public keys: import, back up, delete.'],
        ['7 New key', 'Create your own key pair.']
      ),
      t('Typical first run: 1) create your key, 2) share your public key, 3) import your contact\'s public key, 4) encrypt to them.')
    ],
    actions: [go('generate', 'Create my key', 'add_moderator'), say('status', 'Check my keyring')],
    related: ['app-routing', 'app-shortcuts']
  },
  {
    id: 'app-encrypt',
    group: 'app',
    title: 'Encrypting a message',
    keywords: [['how to encrypt', 6], ['steps to encrypt', 6], ['encrypt a message', 6], ['encrypt view', 5], ['recipient', 3], ['recipients', 3], ['encrypt file', 5]],
    patterns: [/\bhow (do|can) i encrypt/, /\bsteps?\b.*\bencrypt/],
    answer: [
      list(
        'Choose one or more recipients (their public keys must be in your keyring; you can import or search the keyserver from the picker). No keys? Switch step 1 to "Password".',
        'Optional: keep "Also encrypt to me" and tick "Sign the message".',
        'Type the message, or load a small file (max 2MB, embedded as a data URL).',
        'Press Encrypt, then copy the text, copy as link, or create a short link.',
        'Or set "Deliver as" to a photo, a sound or a cover text: Encrypt & hide gives you a file (or text) that does not look like a message at all.'
      ),
      t('The plaintext is wiped from the box 30 seconds after encrypting.')
    ],
    actions: [go('encrypt', 'Open Encrypt', 'lock'), go('encrypt', 'Use a password instead', 'password', { mode: 'password' })],
    related: ['sec-links', 'pgp-encrypt-self', 'app-password-encrypt']
  },
  {
    id: 'app-decrypt',
    group: 'app',
    title: 'Decrypting a message',
    keywords: [['how to decrypt', 6], ['steps to decrypt', 6], ['decrypt a message', 6], ['decrypt view', 5], ['read message', 4], ['open message', 4]],
    patterns: [/\bhow (do|can) i (decrypt|read)/, /\bsteps?\b.*\bdecrypt/],
    answer: [
      list(
        'Paste the PGP MESSAGE block, or drop an .asc/.pgp file.',
        'The tool reads which keys the message was encrypted to and selects your matching secret key.',
        'Enter your passphrase when asked. The result shows the text and, if present, the signature status.'
      ),
      t('If no key matches, the message was not encrypted to any key in this browser.'),
      t('Locked with a password? The tool notices, tries the passwords saved in your vault, and otherwise asks for the one the sender gave you.'),
      t('Got a photo, a WAV or a text that hides a message? Drop or paste it here (or anywhere on the page): the hidden message is found and, when the same password locks both, decrypted right away.')
    ],
    actions: [go('decrypt', 'Open Decrypt', 'lock_open')],
    related: ['app-verify', 'pgp-subkeys', 'pgp-symmetric']
  },
  {
    id: 'app-password-encrypt',
    group: 'app',
    title: 'Encrypting with a password here',
    keywords: [['password mode', 6], ['one click', 4], ['encrypt with password', 6], ['encrypt without a key', 6], ['no recipient key', 5], ['generate a password', 5]],
    patterns: [/how (do|can) i encrypt .*(password|without (a |any )?keys?)/],
    answer: [
      list(
        'Open Encrypt and switch step 1 to "Password" (it is the default when you have no keys).',
        'A strong password is generated for you (about 120 bits). You can generate another, pick a saved one, or type your own.',
        'Write the message and press Encrypt.',
        'Copy the encrypted text or the link, and send the password separately, over another channel.',
        'Optional: "Save to vault" keeps the password in this browser (unencrypted) so you can decrypt replies later.'
      ),
      t('Signing still works if you have your own key: the recipient can then check it really came from you.')
    ],
    actions: [go('encrypt', 'Encrypt with a password', 'password', { mode: 'password' })],
    related: ['pgp-share-password', 'pgp-symmetric', 'app-shared-secrets']
  },
  {
    id: 'app-sign',
    group: 'app',
    title: 'Signing',
    keywords: [['how to sign', 6], ['sign a message', 6], ['sign view', 5]],
    patterns: [/\bhow (do|can) i sign/],
    answer: [
      list('Choose "Sign as" (one of your secret keys).', 'Choose clear-signed or detached.', 'Type or paste the text, press Sign, unlock, then copy the result.')
    ],
    actions: [go('sign', 'Open Sign', 'draw')],
    related: ['pgp-signature-types']
  },
  {
    id: 'app-verify',
    group: 'app',
    title: 'Verifying a signature',
    keywords: [['how to verify', 6], ['steps to check a signature', 6], ['verify a signature', 6], ['verify view', 5], ['check signature', 5]],
    patterns: [/\bhow (do|can) i verify/, /\bsteps?\b.*\b(verify|check)\b.*\bsignature/],
    answer: [
      list(
        'Paste a clear-signed message, or a detached signature plus the exact original text or file.',
        'The signer\'s public key must be in your keyring. If it isn\'t, you can fetch it from the keyserver from the result.',
        'A valid result means: signed by that key and unchanged. Whether the key is really that person is up to you (check the fingerprint).'
      )
    ],
    actions: [go('verify', 'Open Verify', 'verified')],
    related: ['pgp-trust', 'pgp-signature-types']
  },
  {
    id: 'app-hide',
    group: 'app',
    title: 'Hiding a message in an image, audio or text',
    keywords: [['hide a message', 6], ['hide view', 5], ['steganography', 5], ['hide in image', 6], ['hide in a picture', 6], ['hide in audio', 6], ['hidden message', 4], ['reveal', 3], ['carrier', 3], ['invisible', 3], ['jpeg', 2], ['jpg', 2], ['png', 2], ['mp3', 2], ['wav', 2]],
    patterns: [/hide.*(message|text|it|secret).*(image|picture|photo|png|audio|sound|wav|song|text)/, /(reveal|extract|find).*hidden/],
    answer: [
      t('Sending: encrypt as usual, press Hide it under the result, then Random photo (or your own file, a sound, or a cover text). It hides at once: download the result. Or set "Deliver as" before encrypting, and Encrypt & hide does both; the choice is remembered.'),
      t('Receiving: drop the photo or WAV, or paste the text, into Decrypt (or anywhere on the page). The hidden message is found and decrypted.'),
      kv(
        ['With a password', 'The same password locks the message and the hiding: one secret to share. The receiver types it once.'],
        ['With keys', 'No hiding password: the recipients open it with their key, like any message.'],
        ['Hide screen', 'For hiding other text, a separate hiding password, or revealing without decrypting.']
      ),
      warn('Send images and WAVs as files. Chat apps recompress photos and audio, and that wipes the hidden message.')
    ],
    actions: [go('encrypt', 'Encrypt & hide', 'visibility_off', { deliver: 'image' }), go('decrypt', 'Open a hidden message', 'lock_open'), go('hide', 'Open Hide', 'blur_on')],
    related: ['pgp-stego', 'app-stock-carriers']
  },
  {
    id: 'app-stock-carriers',
    group: 'app',
    title: 'Free images and sounds to hide in',
    keywords: [['stock', 5], ['free image', 6], ['free photo', 6], ['free sound', 6], ['openverse', 6], ['picsum', 6], ['random photo', 6], ['where do i get an image', 6], ['find a carrier', 6], ['cover image', 5]],
    patterns: [/(where|how).*(get|find|download).*(image|picture|photo|sound|audio|carrier)/, /don'?t have (an? )?(image|picture|photo|sound|audio file)/],
    answer: [
      t('Wherever you pick a carrier (Encrypt\'s "Hide it", "Deliver as", or Hide), press Random photo / Random sound, or Search free… to choose one:'),
      kv(
        ['Search', 'Openverse: photos and sounds from Flickr, Wikimedia Commons, Freesound, Jamendo… Only CC0 / public-domain results, so no attribution is needed.'],
        ['Random photo', 'One click, from picsum.photos. No search words sent.'],
        ['Network', 'Your search words go to api.openverse.org; the file comes from its host. No cookies, no referrer, nothing about your message.']
      ),
      t('A public file can be found again and compared with yours, so stock carriers are changed first: images are randomly cropped and rescaled; sounds are trimmed to 45 s, shifted and made slightly quieter.'),
      warn('Your own photos and recordings are still the safest carriers: nobody else has the original.')
    ],
    actions: [go('hide', 'Open Hide', 'blur_on')],
    related: ['app-hide', 'pgp-stego', 'sec-network']
  },
  {
    id: 'app-keyring',
    group: 'app',
    title: 'The keyring',
    keywords: [['keyring', 5], ['my keys', 4], ['contacts', 3], ['manage keys', 5], ['delete key', 4], ['remove key', 4], ['unsaved', 4], ['import key', 4]],
    patterns: [/\bhow (do|can) i (delete|remove|import|manage|add)/],
    answer: [
      list(
        'Filter by My keys (with a secret part) or Contacts.',
        'Details opens a drawer with fingerprint, export, default identity and delete.',
        'Keys imported for a one-off use may be "unsaved": they live in memory until you Save them.',
        'Backup exports everything as JSON (secret keys and saved passwords included); Restore loads it back.',
        'Passwords used for password encryption appear under "Shared secrets".'
      ),
      t('From here you can also type commands: "keys", "show <name>", "save all", "delete <name>".')
    ],
    actions: [go('keyring', 'Open keyring', 'vpn_key'), say('keys', 'List keys here')],
    related: ['app-backup', 'app-default-identity', 'app-shared-secrets']
  },
  {
    id: 'app-shared-secrets',
    group: 'app',
    title: 'Saved passwords (shared secrets)',
    keywords: [['saved passwords', 6], ['shared secrets', 6], ['password vault', 6], ['saved password', 5], ['delete password', 5], ['my passwords', 5]],
    patterns: [/(where|how) .*(saved|stored|my) passwords?/],
    answer: [
      t('Every password you encrypt with is listed under Keyring → Shared secrets.'),
      kv(
        ['Unsaved', 'Kept in memory only, gone when you close the tab.'],
        ['Saved', 'Stored in this browser profile (localStorage, stored-secrets.symmetric), NOT encrypted: anyone using this browser can read them.'],
        ['Backup', 'Saved passwords are included in the keyring backup file. Keep that file safe.'],
        ['Decrypt', 'Password-locked messages are tried against all your saved passwords first.']
      ),
      t('From the list you can reveal, copy, rename, delete, or encrypt a new message with a password. Delete a password once the exchange is over.')
    ],
    actions: [go('keyring', 'Open Shared secrets', 'vpn_key')],
    related: ['pgp-share-password', 'sec-storage', 'app-backup']
  },
  {
    id: 'app-generate',
    group: 'app',
    title: 'Creating a key pair',
    keywords: [['create key', 6], ['generate key', 6], ['new key', 5], ['make a key', 6], ['key generation', 5], ['generate', 2], ['create', 1]],
    patterns: [/\bhow (do|can) i (create|generate|make).*key/],
    answer: [
      list(
        'Enter your name and/or email: they become the key\'s user ID.',
        'Algorithm: Modern (curve25519) unless you must support very old software.',
        'Expiry: 2 years is a good default.',
        'Passphrase: strongly recommended.'
      ),
      t('The key is saved in this browser and becomes your default identity if you have none. Back it up afterwards.')
    ],
    actions: [go('generate', 'Open New key', 'add_moderator')],
    related: ['pgp-algorithms', 'pgp-passphrase', 'pgp-expiry']
  },
  {
    id: 'app-routing',
    group: 'app',
    title: 'Paste & drop anywhere',
    keywords: [['paste', 3], ['drop', 3], ['drag', 3], ['automatic', 2], ['routing', 3], ['file', 1]],
    patterns: [],
    answer: [
      t('Paste (outside a text box) or drop a file anywhere on the page. The tool detects the PGP block type and opens the right place: keys → Import, messages → Decrypt, signatures → Verify.'),
      t('You can also paste a block into this prompt: I will route it without echoing it.')
    ],
    related: ['pgp-armor']
  },
  {
    id: 'app-shortcuts',
    group: 'app',
    title: 'Keyboard shortcuts',
    keywords: [['shortcut', 5], ['shortcuts', 5], ['keyboard', 4], ['hotkey', 5], ['alt', 2]],
    patterns: [],
    answer: [
      kv(['Alt+1 … Alt+8', 'Jump to Encrypt, Decrypt, Sign, Verify, Hide, Keyring, New key, Transparency'], ['Alt+0 or ?', 'Open GHOST'], ['Esc', 'Close dialogs and this drawer'], ['↑ / ↓ in this prompt', 'Command history'], ['Tab in this prompt', 'Complete commands and key names'])
    ],
    related: ['app-overview']
  },
  {
    id: 'app-backup',
    group: 'app',
    title: 'Backup and restore',
    keywords: [['backup', 6], ['back up', 6], ['restore', 5], ['export', 3], ['move keys', 5], ['another browser', 5], ['other computer', 5], ['transfer', 3]],
    patterns: [/\b(new|another|other) (computer|laptop|browser|device|phone)/],
    answer: [
      list(
        'Keyring → Backup downloads pgp-keys.json with every key, secret keys included (still passphrase-protected if they were).',
        'On the other browser: Keyring → Restore → Add keys (merge) or Replace all.',
        'To export a single key, open its Details drawer and use the public or secret export.'
      ),
      warn('Store the backup file somewhere safe: a key without passphrase in it can be used by anyone who finds the file.')
    ],
    actions: [{ label: 'Backup now', icon: 'download', type: 'backup' }, go('keyring', 'Open keyring', 'vpn_key')],
    related: ['sec-storage', 'pgp-passphrase']
  },
  {
    id: 'app-default-identity',
    group: 'app',
    title: 'Default identity',
    keywords: [['default identity', 6], ['default key', 6], ['identity', 2], ['sign as', 4], ['whoami', 3]],
    patterns: [],
    answer: [
      t('Your default identity is the secret key preselected for signing and "encrypt to me". Change it from a key\'s Details drawer, or type "default <name>".')
    ],
    actions: [say('whoami', 'Who am I?')],
    related: ['app-keyring']
  },
  {
    id: 'app-lock',
    group: 'app',
    title: 'Locking keys',
    keywords: [['lock', 4], ['lock keys', 6], ['forget passphrase', 3], ['unlocked', 4], ['session', 2]],
    patterns: [],
    answer: [
      t('When you unlock a secret key, the decrypted copy is kept in memory so you don\'t retype the passphrase each time. "Lock" in the header (or the "lock" command) forgets all of them. Closing the tab does too.')
    ],
    actions: [{ label: 'Lock all now', icon: 'lock', type: 'lock' }],
    related: ['pgp-passphrase']
  },

  // ---------------------------------------------------------------- situational knowledge
  {
    id: 'situation-lost-passphrase',
    group: 'pgp',
    title: 'Lost passphrase',
    keywords: [['forgot passphrase', 8], ['forgot my passphrase', 8], ['lost passphrase', 8], ['forgot password', 7], ['recover passphrase', 8], ['reset passphrase', 8]],
    patterns: [/\b(forgot|lost|can'?t remember|reset|recover).*(passphrase|password)/],
    answer: [
      t('There is no recovery: the passphrase is the only thing that decrypts the stored secret key, and nobody (including codref) has a copy.'),
      list(
        'Try variations you might have used, or any password manager you use.',
        'If it\'s truly lost: create a new key, send the new public key to your contacts, and stop using the old one.',
        'Messages encrypted only to the old key can no longer be read.'
      )
    ],
    actions: [go('generate', 'Create a new key', 'add_moderator')],
    related: ['pgp-passphrase', 'pgp-expiry']
  },
  {
    id: 'situation-compromised',
    group: 'pgp',
    title: 'My key may be compromised',
    keywords: [['compromised', 7], ['leaked', 7], ['stolen', 7], ['hacked', 6], ['exposed', 5]],
    patterns: [/\b(key|secret|passphrase).*(leaked|stolen|compromised|exposed)/],
    answer: [
      list(
        'Stop using the key now and delete it from shared browsers.',
        'Create a new key pair and send the new public key to your contacts over a channel they trust.',
        'If you published the old key, revoke it with the tool you have the key in (GnuPG: gpg --gen-revoke) and upload the revocation.',
        'Assume everything encrypted to the old key can be read by the attacker.'
      )
    ],
    actions: [go('generate', 'Create a new key', 'add_moderator'), go('keyring', 'Open keyring', 'vpn_key')],
    related: ['pgp-expiry']
  }
]

export const TOPIC_BY_ID = Object.fromEntries(TOPICS.map((topic) => [topic.id, topic]))

export const STARTERS = ['Give me a tour', 'What leaves my browser?', 'What is PGP?', 'I want to send a secret message', 'status']
