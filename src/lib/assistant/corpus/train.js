// Training utterances for GHOST's intent classifier and lexical index.
// One entry per intent id (the same id the engine reports as `source`). Adding a capability =
// a handler in registry.js + its examples here, then `npm run train:assistant`.
// Keep held-out evaluation sentences (corpus/eval.jsonl) OUT of this file.

export const TRAIN = {
  // ------------------------------------------------------------------ security
  'topic:sec-overview': [
    'is this safe', 'is this tool secure', 'can i trust this site', 'how secure is this',
    'is it safe to use pgp in a browser', 'how does this keep me safe', 'security of this app',
    'is my data private here', 'can i trust you with my keys', 'is web pgp a good idea',
    'how safe is it to generate keys here', 'is everything client side', 'does it run locally',
    'privacy of this tool', 'is it risky to use this', 'is wc-pgp secure',
    'what protects my keys', 'safe to type secrets here?', 'is this end to end',
    'security model of this page',
    'how trustworthy is this tool',
    'is a web based encryption tool safe',
    'are my keys protected',
    'can i rely on this for sensitive stuff',
    'is it secure enough for journalists',
    'does this page protect my privacy'
  ],
  'topic:sec-network': [
    'what leaves my browser', 'does anything get sent to a server', 'do you send my data anywhere',
    'is there any tracking', 'do you collect analytics', 'what network requests does it make',
    'does it phone home', 'does it upload my keys', 'is my message sent to your server',
    'can it work offline', 'does it need internet', 'telemetry?', 'what data goes out',
    'which requests leave the page', 'do you see what i type', 'is anything uploaded',
    'what does the server learn', 'does it talk to the network', 'do you log my messages',
    'is my plaintext transmitted',
    'do you send anything over the internet',
    'will it work with no connection',
    'does it contact any server',
    'are you watching what i do',
    'do my keys get transmitted',
    'is there a backend',
    'what does the network tab show',
    'does the page track me'
  ],
  'topic:sec-storage': [
    'where are my keys saved', 'where is my private key stored', 'how are keys persisted',
    'localstorage', 'are my keys in a cookie', 'what happens if i clear browser data',
    'where does it keep my keys', 'do keys survive closing the tab', 'how is my secret key stored',
    'is my key saved on disk', 'storage location of keys', 'are keys kept in memory',
    'where is the keyring kept', 'do you store my passphrase', 'where are preferences saved',
    'is the chat saved', 'keys stored in browser storage', 'will my keys still be here tomorrow',
    'is my secret key saved anywhere',
    'where does the browser put my keys',
    'will my keys be remembered next time',
    'are keys deleted when i close the window',
    'if i clear cookies do i lose my keys',
    'is the key file saved on my computer',
    'do keys persist across sessions'
  ],
  'topic:sec-links': [
    'what is a decrypt link', 'how does copy as link work', 'short link', 'is the short url safe',
    'what does the minify service see', 'can i share a link instead of text', 'how long does a short link last',
    'what is the part after the hash', 'share encrypted message as url', 'is the link one time',
    'url fragment', 'does the link contain my message', 'make a short url of the message',
    'who can open the link', 'link expires after 72 hours?', 'how do i share the result as a link',
    'is sharing a link private',
    'can the url leak my message',
    'what does the link contain',
    'is the hash part sent to the server',
    'link vs text sharing',
    'can anyone with the link read it'
  ],
  'topic:sec-threats': [
    'what can go wrong', 'threat model', 'what does this not protect against', 'can malware steal my key',
    'are browser extensions a risk', 'what about keyloggers', 'shared computer risks', 'limits of this tool',
    'can a hacker read my messages', 'xss risk', 'weaknesses of browser pgp', 'is it safe on a compromised computer',
    'when should i not use this', 'dangers of using pgp in the browser', 'attacks against this app',
    'what if someone uses my computer',
    'what could compromise my keys',
    'is it dangerous on a library computer',
    'can spyware read the page',
    'risks of using it on a shared pc',
    'what are the security limits',
    'could an attacker steal my secrets',
    'is my key safe if my computer is infected',
    'what about public computers'
  ],
  'topic:sec-assistant': [
    'who are you', 'what are you', 'are you an ai', 'are you chatgpt', 'are you a bot', 'what is ghost',
    'are you a language model', 'is this assistant an llm', 'how do you work ghost', 'are you human',
    'what can you do for me', 'is this chat sent to openai', 'do you use ai', 'introduce yourself',
    'what is this assistant', 'are you smart',
    'is this an ai assistant',
    'are you a real person',
    'are you machine learning',
    'is ghost a chatbot',
    'do you send my questions to a model',
    'are you gpt'
  ],

  // ------------------------------------------------------------------ PGP basics
  'topic:pgp-what': [
    'what is pgp', 'explain pgp', 'what does pgp stand for', 'pretty good privacy', 'what is openpgp',
    'what is gpg', 'tell me about pgp', 'pgp meaning', 'what is gnupg', 'define pgp',
    'what is this pgp thing', 'pgp for dummies', 'who invented pgp', 'what does openpgp do',
    'basics of pgp', 'pgp in simple words',
    'what is open pgp exactly',
    'i never heard of pgp',
    'how does pgp work in general',
    'short explanation of pgp',
    'pgp what does it do'
  ],
  'topic:pgp-why': [
    'why is pgp still used', 'is pgp obsolete', 'why use pgp', 'is pgp dead', 'why not just use signal',
    'is pgp outdated', 'pgp alternatives', 'why would anyone use pgp today', 'what is pgp good for',
    'pgp vs signal', 'is pgp still relevant', 'downsides of pgp', 'does pgp have forward secrecy',
    'why do people still use gpg', 'advantages of pgp', 'is pgp worth it',
    'is pgp still worth using',
    'why would i use pgp instead of a messenger',
    'is pgp old',
    'why still pgp in 2026',
    'pgp still around?',
    'why use gpg at all'
  ],
  'topic:pgp-keypair': [
    'difference between public key and private key', 'public vs private key', 'what is a public key',
    'what is a private key', 'what is a secret key', 'what is a key pair', 'which key do i share',
    'can i give out my public key', 'should i share my private key', 'public or secret key',
    'what are the two keys', 'explain public key cryptography', 'which key encrypts',
    'which key decrypts', 'what is asymmetric encryption', 'my keys vs contacts',
    'which key should stay secret',
    'can i publish my public key',
    'what is the difference between my two keys',
    'which one do i send to people',
    'private key vs public key what to share'
  ],
  'topic:pgp-fingerprint': [
    'what is a fingerprint', 'what is a key id', 'fingerprint vs key id', 'what does 0x mean',
    'how do i identify a key', 'what is the long hex string', 'is the short key id enough',
    'what is a key fingerprint for', 'compare fingerprints', 'key id collisions',
    'fingerprint meaning', 'where is the fingerprint of my key', 'why 40 characters',
    'is the key id unique',
    'why is the short id not enough',
    'what is the 0x number',
    'how do i verify a fingerprint',
    'what does the key id identify'
  ],
  'topic:pgp-userid': [
    'what is a user id', 'what is a uid', 'name and email on a key', 'can a key have several emails',
    'what is the comment field', 'does the user id prove identity', 'user id meaning',
    'what goes in the name field', 'can anyone use my email on a key', 'what is the key label',
    'can a key have more than one email address',
    'what is in the user id',
    'does the email on the key prove anything',
    'can i add a second email to my key',
    'what does uid mean'
  ],
  'topic:pgp-passphrase': [
    'what is a passphrase', 'should i use a passphrase', 'do i need a password on my key',
    'how strong should my passphrase be', 'is a key without passphrase safe', 'passphrase tips',
    'what does the passphrase protect', 'unlock key', 'good passphrase', 'can i skip the passphrase',
    'why does it ask for a password', 'unprotected key', 'how long should the passphrase be',
    'can the passphrase be reset',
    'can i leave the password blank',
    'is an empty passphrase ok',
    'what if i do not set a passphrase',
    'how do i pick a good password for my key',
    'is a passphrase required',
    'passphrase strength'
  ],
  'topic:pgp-expiry': [
    'should my key expire', 'what is key expiry', 'what is revocation', 'how do i revoke a key',
    'expired key', 'what does expiration mean', 'can i extend my key expiry', 'revoked key meaning',
    'what happens when a key expires', 'expiry date for keys', 'revocation certificate',
    'why does my contact key say expired', 'how long should a key be valid',
    'when does my key expire',
    'can i revoke my key',
    'what happens to an expired key',
    'should keys have an end date',
    'key validity period'
  ],
  'topic:pgp-algorithms': [
    'which algorithm should i choose', 'rsa or ecc', 'curve25519 vs rsa', 'what is ed25519',
    'is rsa 2048 enough', 'should i use rsa 4096', 'what key size', 'why are nist curves unsafe',
    'what is brainpool', 'best algorithm for pgp', 'modern vs compatible algorithm', 'ecc keys',
    'which curve is best', 'is p256 broken', 'key length',
    'which curves are unsafe',
    'are nist curves bad',
    'rsa vs ed25519',
    'what algorithm does modern use',
    'how many bits should my key have',
    'is curve25519 secure'
  ],
  'topic:pgp-subkeys': [
    'what is a subkey', 'primary key vs subkey', 'what is a master key', 'why does the message name a key i dont have',
    'encryption subkey', 'how do subkeys work', 'subkeys explained', 'unknown key id in message',
    'what is a sub key',
    'primary and subkey difference',
    'why do i have several key ids',
    'what is the encryption subkey for',
    'the key id in the message is not in my list'
  ],
  'topic:pgp-armor': [
    'what is ascii armor', 'what does begin pgp mean', 'what is an asc file', 'armored text',
    'what are these begin pgp blocks', 'what is a pgp message block', 'base64 pgp', 'armour',
    'difference between asc and gpg files', 'what is a public key block',
    'what is armor',
    'why the begin and end lines',
    'what is an armored key',
    'what format is the pgp text',
    'why is the message in base64'
  ],
  'topic:pgp-sign-vs-encrypt': [
    'sign or encrypt', 'difference between signing and encrypting', 'signing vs encryption',
    'should i sign or encrypt', 'can i sign and encrypt', 'what does signing do',
    'integrity vs confidentiality', 'is a signed message secret', 'both sign and encrypt',
    'what is the point of signing', 'encrypting versus signing',
    'does signing encrypt the text',
    'encryption or signature which one',
    'is a signature the same as encryption',
    'why sign if i encrypt'
  ],
  'topic:pgp-signature-types': [
    'detached vs clear signed', 'what is a detached signature', 'what is clearsign',
    'clear-signed or detached', 'inline signature', 'what is a sig file', 'which signature type',
    'detached signature for files', 'clearsigned message meaning',
    'clearsign vs detached signature',
    'what is a detached sig',
    'which is better clear signed or detached',
    'sign inline or separate file'
  ],
  'topic:pgp-keyserver': [
    'what is a keyserver', 'how do i find someones public key', 'search for a key', 'look up a key by email',
    'keys.openpgp.org', 'publish my key', 'can i trust keys from a keyserver', 'key server lookup',
    'find a public key online', 'does the keyserver see my search', 'upload key to keyserver',
    'public key directory',
    'how do i search keys by email',
    'where can i find public keys',
    'what is a key server for',
    'search keys online'
  ],
  'topic:pgp-trust': [
    'how do i know a key is really theirs', 'can i trust this key', 'web of trust', 'fake key',
    'how to verify a key belongs to someone', 'man in the middle', 'someone could impersonate my friend',
    'is this public key authentic', 'key verification', 'how do i check a key is genuine',
    'can someone fake a key with my name',
    'how can i tell if a key is fake',
    'is this key really from my friend',
    'how do i confirm someones key',
    'could the key be from an impostor',
    'what makes a key trustworthy'
  ],
  'topic:pgp-encrypt-self': [
    'encrypt to self', 'i cant read my own sent message', 'also encrypt to me', 'read my own encrypted message',
    'why cant i decrypt what i sent', 'add myself as recipient', 'encrypt to me option',
    'keep a readable copy of sent messages',
    'why cant i read what i encrypted',
    'i cannot decrypt my own message',
    'how do i read sent messages later',
    'include myself in recipients',
    'can i decrypt my own encrypted message'
  ],

  // ------------------------------------------------------------------ the app
  'topic:app-overview': [
    'how does this work', 'how do i use this', 'what can i do here', 'how does this app work',
    'getting started guide', 'overview of the tool', 'what are the features', 'how to use wc-pgp',
    'what does this tool do', 'explain the interface', 'what is the left rail', 'first steps',
    'how is this organised', 'what are the menu items',
    'give me a summary of the app',
    'what is this app for',
    'what features are there',
    'explain the screens',
    'what can i do with this tool'
  ],
  'topic:app-encrypt': [
    'how do i encrypt', 'how to encrypt a message', 'how can i encrypt a file', 'steps to encrypt',
    'how does the encrypt screen work', 'encrypt a message how', 'choose recipients', 'how to add recipients',
    'can i encrypt a file', 'encrypt view', 'how do i encrypt text', 'max file size for encryption',
    'steps for encrypting',
    'how do i encrypt something for someone',
    'how do i add a recipient',
    'how big can the file be',
    'how does encryption work here',
    'what are the instructions for encrypting'
  ],
  'topic:app-decrypt': [
    'how do i decrypt', 'how to decrypt a message', 'how can i read an encrypted message', 'steps to decrypt',
    'decrypt view', 'how does decryption work here', 'how do i open a pgp message', 'decrypt a file how',
    'no key matches the message', 'how to decrypt text',
    'steps for decrypting',
    'how do i read an encrypted message here',
    'how to open an encrypted message',
    'where do i paste an encrypted message',
    'decrypting how to',
    'what steps do i follow to decrypt', 'decryption steps', 'list the steps for opening a pgp message',
    'what are the instructions for decrypting'
  ],
  'topic:app-hide': [
    'how do i hide a message in an image', 'hide my encrypted message in a picture', 'how to hide text inside a photo',
    'can i hide a message in an audio file', 'put a secret inside a wav', 'hide a pgp message in a song',
    'how does the hide screen work', 'steps to hide a message', 'hide view', 'how do i use steganography here',
    'how to reveal a hidden message', 'extract the message hidden in this png', 'i received a picture with a hidden message',
    'how do i get the message out of the image', 'hide something in a cover text', 'invisible characters message how',
    'embed ciphertext in an image', 'conceal my message inside a photo', 'tuck a message into a sound file',
    'how do i read a message hidden in audio', 'hide in image how', 'make a picture that carries my message',
    'slip my ciphertext into a jpg', 'smuggle an encrypted note inside an mp3',
    'encrypt and hide in one go', 'what does deliver as photo do', 'deliver my message inside a sound',
    'someone sent me a photo that hides a message how do i open it', 'decrypt a hidden message from a picture'
  ],
  'topic:app-stock-carriers': [
    'where do i get an image to hide in', 'i do not have a photo to use', 'find a free picture for hiding',
    'free sound to hide my message', 'where can i find a carrier image', 'stock photos for steganography',
    'what is openverse', 'what is picsum', 'random photo button', 'can i use a stock image as carrier',
    'search free images', 'download a free audio clip to use as a carrier', 'i have no picture what can i use',
    'is it ok to use pictures from the internet', 'do i need to credit the photo', 'license of the free images',
    'why is the stock image cropped', 'why was my sound trimmed to 45 seconds', 'is a public image a good carrier',
    'free cover image', 'get a cover sound',
    'no picture of my own to hide the message in', 'can i search pictures for hiding from here'
  ],
  'topic:app-sign': [
    'how do i sign', 'how to sign a message', 'how can i sign text', 'steps to sign', 'sign view',
    'how does signing work here', 'sign a message how', 'how to create a signature',
    'steps for signing',
    'how do i sign something',
    'how does sign work',
    'how to make a signature here',
    'signing how to'
  ],
  'topic:app-verify': [
    'how do i verify', 'how to verify a signature', 'how can i check a signature', 'steps to verify',
    'verify view', 'how does verification work', 'check signature how', 'what does a valid signature mean',
    'steps for verifying',
    'how do i check who signed',
    'how does verify work',
    'how to check a signature here',
    'verifying how to',
    'what are the instructions for verifying'
  ],
  'topic:app-keyring': [
    'how do i manage my keys', 'keyring', 'how to delete a key', 'how do i remove a contact',
    'how to import a key', 'what does unsaved mean', 'my keys and contacts', 'manage keys',
    'how can i add a contact', 'where is the list of keys', 'how to save an imported key', 'keyring screen',
    'how do i delete a contact',
    'how to add someones key',
    'how do i save a key permanently',
    'how do i see all my keys',
    'remove a key from the list'
  ],
  'topic:app-generate': [
    'how do i create a key', 'how to generate a key', 'generate key', 'make a new key pair',
    'create key', 'how can i make a pgp key', 'key generation', 'new key options', 'how to create my own key',
    'steps to generate a key', 'create a keypair',
    'how do i generate a key pair',
    'what settings for a new key',
    'create a new identity',
    'how to make a key',
    'new key settings'
  ],
  'topic:app-routing': [
    'can i paste anywhere', 'drag and drop a file', 'what happens if i paste a key', 'drop an asc file',
    'automatic routing', 'paste a message on the page', 'can i drop files', 'paste detection',
    'can i paste a message anywhere on the page',
    'does drag and drop work',
    'paste a key on the page',
    'dropping files on the page'
  ],
  'topic:app-shortcuts': [
    'keyboard shortcuts', 'hotkeys', 'shortcut keys', 'is there a shortcut', 'alt keys',
    'how to open ghost with keyboard', 'keyboard navigation', 'key bindings',
    'what keyboard shortcuts are there',
    'keyboard keys to switch views',
    'alt number shortcuts',
    'is there a hotkey for ghost'
  ],
  'topic:app-backup': [
    'how do i backup my keys', 'backup', 'restore keys', 'how to restore a backup', 'export all keys',
    'back up my keyring', 'how to export my key', 'restore from json', 'save a copy of my keys',
    'download my keys', 'import backup file', 'is the backup encrypted',
    'how do i back up',
    'make a backup of my keys',
    'restore my keyring',
    'export my keyring',
    'where can i backup my keys'
  ],
  'topic:app-default-identity': [
    'default identity', 'what is the default key', 'change default key', 'set my default identity',
    'which key is used to sign by default', 'sign as', 'default signer', 'switch identity',
    'what is my default identity',
    'how to set the default signing key',
    'change which key i sign with',
    'default key setting'
  ],
  'topic:app-lock': [
    'lock keys', 'how do i lock my keys', 'what does lock do', 'forget unlocked keys', 'unlocked keys',
    'lock button', 'clear passphrase from memory', 'how long do keys stay unlocked',
    'how to lock my keys',
    'lock everything now',
    'what does locking do',
    'forget all passphrases'
  ],
  'topic:situation-lost-passphrase': [
    'i forgot my passphrase', 'forgot password', 'lost my passphrase', 'can you recover my passphrase',
    'reset passphrase', 'i cant remember my password', 'passphrase lost what now', 'recover password for key',
    'forgotten passphrase', 'i dont remember the passphrase of my key',
    'i lost the passphrase',
    'what if i forget my passphrase',
    'my password does not work anymore',
    'reset my key password'
  ],
  'topic:situation-compromised': [
    'my key was stolen', 'my private key leaked', 'key compromised', 'someone has my secret key',
    'i got hacked', 'my passphrase was exposed', 'my laptop with my key was stolen', 'what if my key is compromised',
    'i accidentally shared my private key', 'leaked key',
    'my key is compromised',
    'somebody got my private key',
    'i shared my secret key by mistake',
    'my secret key may be stolen'
  ],

  'topic:pgp-stego': [
    'is steganography secure', 'is hiding a message safe', 'can someone detect a hidden message',
    'can the police find the hidden message', 'is hiding the same as encrypting', 'why hide if it is already encrypted',
    'what is steganography', 'does hiding replace encryption', 'how detectable is the hidden data',
    'can my boss see there is a message in the picture', 'is the invisible text method safe', 'what does the hiding password do',
    'should i encrypt before hiding', 'is stego worth it', 'can forensic tools find it',
    'what is lsb matching', 'how much of the image should i use', 'does hiding give deniability',
    'is it safe to hide unencrypted text', 'how good is the hiding',
    'will people spot that the photo carries data', 'could someone tell the picture was altered'
  ],
  'topic:pgp-symmetric': [
    'what is symmetric encryption', 'what is password encryption', 'how does encrypting with a password work',
    'symmetric vs public key encryption', 'is password encryption secure', 'what is a shared secret',
    'can pgp encrypt with just a password', 'explain symmetric pgp', 'is gpg -c the same thing',
    'how strong is a password encrypted message', 'can a password protected message be cracked',
    'difference between password and key encryption', 'symetric encryption', 'what does conventional encryption mean',
    'who can read a password encrypted message', 'why use keys instead of a password',
    'is it safe to lock a message with a password', 'can openpgp use a passphrase instead of keys', 'can someone guess the password of my message'
  ],
  'topic:pgp-share-password': [
    'how do i share the password safely', 'how do i give them the password', 'how should i send the password',
    'can i email the password with the message', 'where do i send the password', 'how to tell my friend the password',
    'is it ok to put the password in the same email', 'best way to deliver the shared secret',
    'should i send the password by sms', 'how do i pass the password to the recipient',
    'can i put the password in the link', 'what channel for the password', 'send the passwrod safely',
    'how to share a shared secret', 'tell them the password how', 'out of band password sharing',
    'they need the password how do i give it', 'can i write the password beside the encrypted text', 'should the password go in a separate message'
  ],
  'topic:app-password-encrypt': [
    'how do i encrypt with a password here', 'where is the password option', 'how to use password mode',
    'encrypt with password in this app', 'one click encryption without keys', 'how do i generate a password to encrypt',
    'switch encrypt to password', 'can this tool encrypt with a password', 'password encrypt a message in this tool',
    'how do i make a password protected message', 'password encrypt a file here', 'enable password encryption',
    'where do i type the password to encrypt', 'what is the password tab in encrypt', 'encrpyt with pasword',
    'can i choose my own password for encryption', 'generate a new password for the message'
  ],
  'topic:app-shared-secrets': [
    'where are my saved passwords', 'shared secrets list', 'where is the password vault', 'how do i delete a saved password',
    'are saved passwords encrypted', 'where does it keep the passwords i used', 'show my shared secrets',
    'how do i rename a saved password', 'do backups include passwords', 'can others see my saved passwords',
    'where did the password i saved go', 'manage saved passwords', 'remove an old shared secret',
    'is the password vault safe', 'list my passwords', 'copy a saved password', 'unsaved password warning'
  ],

  // ------------------------------------------------------------------ situations
  'situation:write-to': [
    'i want to send a secret message', 'send an encrypted message to bob', 'write to alice',
    'i need to message carol securely', 'encrypt something for my colleague', 'send a secret to my friend',
    'i want to write to dave@example.com', 'send something private to erin', 'help me encrypt a message for frank',
    'i have to email bob privately', 'secret message', 'i want to encrypt a note for my boss',
    'write an encrypted email', 'let me send a private message', 'i would like to send a confidential message to grace',
    'message heidi in secret', 'encrypt for ivan', 'share a secret with judy', 'i am trying to send a secret',
    'compose an encrypted message', 'only bob should read this', 'send it so only alice can read it',
    'i want to message erin',
    'send erin something encrypted',
    'i need to write to someone securely',
    'send a private message to my friend',
    'encrypt a note for alice@example.com',
    'i would like to write to bob',
    'i want to encrypt something', 'encrypt some text for someone', 'encrypt stuff', 'encrypt a thing for a friend'
  ],
  'situation:received-message': [
    'i received an encrypted message', 'someone sent me a pgp message', 'i got an encrypted email',
    'i have an encrypted file', 'bob sent me a secret message', 'there is a pgp block in my email',
    'i got a message i cant read', 'what do i do with an encrypted message', 'received a pgp file',
    'my friend sent me encrypted text', 'i have a message to decrypt', 'got a secret message',
    'someone emailed me an encrypted message',
    'i have an encrypted email',
    'i got sent a pgp message',
    'a pgp message arrived'
  ],
  'situation:received-key': [
    'someone sent me their public key', 'i got a public key', 'alice gave me her key', 'here is a public key',
    'my friend sent me his key', 'i received a key file', 'i have their public key', 'got an asc key from bob',
    'a contact gave me their key', 'what do i do with a public key someone sent',
    'someone gave me a public key',
    'i got sent a key',
    'she sent me her public key',
    'he gave me his public key'
  ],
  'situation:new-user': [
    'i am new', 'first time here', 'get started', 'where do i start', 'i dont have a key', 'i have no keys',
    'beginner', 'set me up', 'getting started with pgp', 'help me set up', 'im a beginner what do i do',
    'new to pgp', 'start from scratch', 'never used pgp before',
    'i am new to all this',
    'first time using pgp',
    'where should i begin',
    'i have never done this',
    'no keys yet',
    'im new', 'new user', 'brand new to encryption'
  ],
  'situation:prove-authorship': [
    'i want to sign a document', 'prove that i wrote this', 'sign my message', 'i need to sign a file',
    'show it was me', 'sign this text', 'prove i sent it', 'confirm i wrote this post',
    'i want to sign a release', 'sign some text', 'make a signature for my document',
    'i want to show i wrote this',
    'sign a document for me',
    'prove my authorship',
    'i need to prove it came from me'
  ],
  'situation:check-authorship': [
    'is this message really from bob', 'who signed this', 'verify this signature', 'check if it was tampered',
    'is this really from my bank', 'was it changed', 'check a signed file', 'verify a signed message',
    'is this authentic', 'who wrote this message', 'check whether this was signed by alice', 'verify that file',
    'did bob really send this',
    'has this been modified',
    'check the signature on this',
    'is this signed by erin',
    'who sent this message really'
  ],
  'situation:move-keys': [
    'i bought a new laptop', 'moving to a new computer', 'switching browser', 'transfer my keys',
    'use my keys on another device', 'new phone', 'move my keys to another browser', 'i have a new pc',
    'keys on a second machine', 'changing computer',
    'i have a new laptop',
    'moving to another browser',
    'new computer how do i get my keys',
    'switch to a different device'
  ],
  'situation:lost-key': [
    'my keys disappeared', 'i lost my key', 'i deleted my key by mistake', 'my keys are gone',
    'cant find my key anymore', 'my secret key is missing', 'keys vanished after clearing data',
    'where did my keys go', 'i removed my key accidentally', 'my keyring is empty now',
    'i deleted my key',
    'my key disappeared',
    'my keys are missing',
    'i lost all my keys'
  ],

  'situation:no-key-recipient': [
    'my friend has no pgp key', 'they dont have a key', 'send a secret to someone without pgp',
    'the recipient has no public key', 'encrypt without keys', 'encrypt with a password', 'i want to use just a password',
    'she doesnt use pgp how can i send her a secret', 'we have no certificates', 'encrypt for someone who has no key',
    'lock this message with a password', 'my colleague doesnt have gpg', 'send something private to my mom she has no keys',
    'no keys on either side', 'protect a message with a shared secret', 'he never set up pgp',
    'encrypt without a certificate', 'can i encrypt if they have no key', 'password protect a message for my boss',
    'one click encryption no keys', 'encrpyt with a pasword', 'my brother has no keys at all', 'my wife doesnt know pgp'
  ],

  // ------------------------------------------------------------------ out of scope
  none: [
    'what is the weather today', 'tell me a joke', 'order a pizza', 'who won the football match',
    'write me a poem', 'how old are you', 'what time is it', 'play some music', 'translate this to french',
    'what is the capital of france', 'recommend a movie', 'how do i cook pasta', 'bitcoin price',
    'book a flight', 'what is love', 'calculate 2 plus 2', 'set an alarm', 'sing a song',
    'how tall is mount everest', 'fix my printer', 'banana', 'asdf', 'lorem ipsum dolor',
    'i like turtles', 'meaning of life', 'news headlines', 'open youtube', 'install windows',
    'who is the president', 'random words here', 'blue sky green grass',
    'tell me a story',
    'something funny please',
    'what is the time now',
    'can you order me a taxi',
    'what day is it',
    'how are you doing',
    'do you like music',
    'make me a sandwich',
    'whats for dinner',
    'how do i lose weight',
    'give me a recipe',
    'what is the score',
    'show me pictures of cats',
    'who are the beatles',
    'how do airplanes fly',
    'recommend me a novel',
    'find me a good song to listen to',
    'download a free game',
    'free stock market tips',
    'show me a nice photo of a dog',
    'suggest a podcast',
    'where can i buy cheap headphones',
    'edit my holiday pictures'
  ]
}
