// Keyring health checks. Pure: takes keyring entries (see useKeyring().entries) and prefs.

const DAY = 86400000
export const UNSAFE_CURVES = ['p256', 'p384', 'p521', 'nistp256', 'nistp384', 'nistp521', 'brainpoolp256r1', 'brainpoolp384r1']

export const shortLabel = (entry) => `${entry.email || entry.name} [0x${entry.id.toUpperCase()}]`

export function weakAlgorithm(algorithm) {
  if (!algorithm || typeof algorithm !== 'object') return ''
  const curve = String(algorithm.curve || '').toLowerCase()
  if (curve && UNSAFE_CURVES.includes(curve)) return `curve ${algorithm.curve}`
  if (String(algorithm.algorithm || '').startsWith('rsa') && algorithm.bits && algorithm.bits < 3072) return `RSA ${algorithm.bits}`
  if (/^(dsa|elgamal)$/i.test(algorithm.algorithm || '')) return algorithm.algorithm
  return ''
}

function expiryTime(entry) {
  if (!entry.expires || entry.expires === Infinity) return null
  const time = new Date(entry.expires).getTime()
  return Number.isFinite(time) ? time : null
}

/**
 * @param secrets shared-secret entries (useSecrets().entries): passwords for symmetric encryption
 * @returns {{level:'warn'|'info'|'ok', code:string, message:string, ids?:string[], action?:object}[]}
 */
export function audit(entries = [], prefs = {}, now = Date.now(), sharedSecrets = []) {
  const findings = []
  const add = (level, code, message, extra = {}) => findings.push({ level, code, message, ...extra })
  const secrets = entries.filter((entry) => entry.hasSecret)

  const openKeyring = { label: 'Open vault', icon: 'vpn_key', type: 'navigate', args: { view: 'keyring' } }
  const unsavedSecrets = sharedSecrets.filter((secret) => secret.unsaved)
  if (unsavedSecrets.length) {
    add('info', 'unsaved-secret', `${unsavedSecrets.length} password(s) used for encryption are only in memory, lost when the page closes. Save them if you will need them again.`, { action: openKeyring })
  }
  if (sharedSecrets.length > unsavedSecrets.length) {
    add('info', 'secrets-cleartext', `${sharedSecrets.length - unsavedSecrets.length} saved password(s) are stored unencrypted in this browser: anyone using this browser profile can read them.`, { action: openKeyring })
  }

  if (!entries.length) {
    add('warn', 'empty', 'Your keyring is empty.', { action: { label: 'Create my key', icon: 'add_moderator', type: 'navigate', args: { view: 'generate' } } })
    return findings
  }
  if (!secrets.length) {
    add('warn', 'no-secret', 'You have no secret key: you can encrypt and verify, but nobody can write to you and you can\'t sign.', {
      action: { label: 'Create my key', icon: 'add_moderator', type: 'navigate', args: { view: 'generate' } }
    })
  }

  const unsaved = entries.filter((entry) => entry.unsaved)
  if (unsaved.length) {
    add('warn', 'unsaved', `${unsaved.length} key(s) only in memory, lost when the page closes: ${unsaved.map(shortLabel).join(', ')}.`, {
      ids: unsaved.map((entry) => entry.id),
      action: { label: 'Save all', icon: 'save', type: 'save', args: { id: 'all' } }
    })
  }

  for (const entry of entries) {
    if (entry.error) add('warn', 'unreadable', `${shortLabel(entry)} could not be parsed: ${entry.error}`, { ids: [entry.id] })
    if (entry.revoked) add('warn', 'revoked', `${shortLabel(entry)} is revoked.`, { ids: [entry.id], action: focus(entry) })
    else if (entry.expired) add(entry.hasSecret ? 'warn' : 'info', 'expired', `${shortLabel(entry)} has expired.`, { ids: [entry.id], action: focus(entry) })
    else {
      const expires = expiryTime(entry)
      if (expires && expires > now && expires - now < 30 * DAY) {
        const days = Math.ceil((expires - now) / DAY)
        add('warn', 'expiring', `${shortLabel(entry)} expires in ${days} day(s).`, { ids: [entry.id], action: focus(entry) })
      }
    }
    if (entry.hasSecret && entry.ready && !entry.locked && !entry.error) {
      add('warn', 'unprotected', `${shortLabel(entry)} has no passphrase: anyone using this browser can use it.`, { ids: [entry.id], action: focus(entry) })
    }
    const weak = weakAlgorithm(entry.algorithm)
    if (weak) add('info', 'weak-algo', `${shortLabel(entry)} uses ${weak}; prefer curve25519 or RSA ≥ 3072.`, { ids: [entry.id] })
  }

  const signers = entries.filter((entry) => entry.canSign)
  if (signers.length > 1 && !signers.some((entry) => entry.id === prefs.defaultSignerId)) {
    add('info', 'no-default', 'Several identities and no default chosen: the first one is preselected for signing.', {
      action: { label: 'Who am I?', icon: 'chat', type: 'say', args: { text: 'whoami' } }
    })
  }

  if (secrets.length) {
    const backedUp = new Set(Array.isArray(prefs.backedUpIds) ? prefs.backedUpIds : [])
    const missing = secrets.filter((entry) => !backedUp.has(entry.id))
    if (missing.length) {
      add('warn', 'no-backup', prefs.lastBackupAt
        ? `${missing.length} secret key(s) added since your last backup.`
        : 'Your secret keys were never backed up from here. Clearing browser data would delete them.', {
        ids: missing.map((entry) => entry.id),
        action: { label: 'Backup now', icon: 'download', type: 'backup' }
      })
    }
  }

  if (!findings.length) add('ok', 'healthy', `All good: ${entries.length} key(s), ${secrets.length} secret.`)
  return findings
}

export const warnCount = (findings) => findings.filter((finding) => finding.level === 'warn').length

function focus(entry) {
  return { label: 'Details', icon: 'open_in_new', type: 'navigate', args: { view: 'keyring', payload: { focusId: entry.id } } }
}
