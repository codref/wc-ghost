// Synonym table for page reading: words and phrases that name the same thing in tech writing.
//
// Each group is a concept. When any of its phrases appears in a passage or a question, both get the
// concept's token ("syn12x": digits keep it out of the stemmer) next to their own words, so "usb stick"
// in a question meets "flash drive" in the article. The original words are kept: a synonym only adds a
// match, it never removes one. Matching is on stemmed words, so plurals and -ing forms come for free.
//
// Keep groups narrow: words that are interchangeable in a how-to, not merely related.
import { normalize, stem, words } from '../assistant/features.js'

export const GROUPS = [
  // storage & media
  ['usb stick', 'usb drive', 'usb key', 'usb flash drive', 'flash drive', 'pendrive', 'thumb drive', 'usb device'],
  ['iso', 'image', 'disk image', 'installer image', 'installation media', 'live usb'],
  ['burn', 'flash', 'write the image', 'dd'],
  ['disk', 'drive', 'hard drive', 'hdd', 'ssd', 'nvme', 'storage'],
  ['partition', 'partitioning', 'cfdisk', 'fdisk', 'gdisk', 'parted'],
  ['format', 'mkfs', 'make filesystem', 'create filesystem'],
  ['mount', 'mounted', 'attach'],
  ['swap', 'swapfile', 'swap file', 'swap partition'],
  ['efi', 'uefi', 'esp', 'efi system partition'],
  ['size', 'big', 'large', 'how much space', 'capacity'],
  // encryption & security
  ['encrypt', 'encrypted', 'encryption', 'luks', 'cryptsetup', 'dm crypt', 'dm_crypt'],
  ['decrypt', 'unlock', 'open the container'],
  ['passphrase', 'password', 'passwd', 'secret'],
  ['cipher', 'algorithm', 'aes', 'encryption algorithm'],
  ['key derivation', 'kdf', 'pbkdf2', 'argon2', 'iterations'],
  ['tls', 'ssl', 'https', 'certificate', 'certbot', 'lets encrypt'],
  // boot
  ['bootloader', 'boot loader', 'grub', 'systemd boot', 'refind'],
  ['boot', 'startup', 'reboot', 'start up', 'at boot'],
  ['initramfs', 'initrd', 'mkinitcpio', 'dracut'],
  ['uuid', 'device id', 'blkid', 'device mapping'],
  ['kernel', 'linux kernel', 'kernel parameters', 'cmdline'],
  ['login manager', 'display manager', 'login screen', 'greeter', 'gdm', 'sddm', 'lightdm'],
  ['window manager', 'compositor', 'wayfire', 'sway', 'hyprland', 'desktop environment'],
  ['terminal', 'console', 'shell', 'command line', 'cli', 'tty', 'terminal emulator'],
  // packages & services
  ['install', 'setup', 'set up', 'get', 'add'],
  ['package', 'packages', 'software', 'dependencies', 'dependency'],
  ['package manager', 'pacman', 'apt', 'yay', 'aur helper', 'dnf', 'brew'],
  ['aur', 'arch user repository'],
  ['service', 'daemon', 'systemd unit', 'unit file', 'systemctl'],
  ['enable', 'turn on', 'activate', 'autostart', 'start at boot'],
  ['disable', 'turn off', 'deactivate'],
  ['restart', 'reload', 'relaunch'],
  ['log', 'logs', 'journal', 'journalctl', 'output'],
  ['config', 'configuration', 'settings', 'conf', 'config file', 'configure'],
  ['environment variable', 'env var', 'env', 'environment'],
  ['update', 'upgrade', 'latest version'],
  ['user', 'account', 'unprivileged user', 'useradd'],
  ['root', 'administrator', 'admin', 'superuser', 'sudo'],
  // network
  ['network', 'internet', 'connectivity', 'lan', 'online'],
  ['wifi', 'wi fi', 'wireless', 'wlan', 'iwd', 'iwctl'],
  ['ethernet', 'wired', 'cable'],
  ['ip address', 'ip', 'address'],
  ['port', 'listening port', 'listen'],
  ['all interfaces', '0.0.0.0', 'every interface', 'any address'],
  ['firewall', 'iptables', 'nftables', 'ufw'],
  ['reverse proxy', 'nginx', 'proxy', 'haproxy', 'load balancer'],
  ['ssh', 'secure shell', 'remote login', 'openssh'],
  ['tunnel', 'port forwarding', 'forward', 'ssh tunnel'],
  ['vpn', 'openvpn', 'wireguard'],
  ['dns', 'domain', 'domain name', 'hostname'],
  ['bluetooth', 'btle', 'ble', 'bluetooth low energy'],
  // servers, containers, cloud
  ['server', 'host', 'machine', 'box', 'vps', 'instance', 'dedicated server'],
  ['docker', 'container', 'containers', 'compose', 'docker compose', 'lxc', 'podman'],
  ['virtual machine', 'vm', 'hypervisor', 'proxmox'],
  ['cloud', 'provider', 'hosting', 'hetzner', 'azure', 'aws'],
  ['price', 'cost', 'costs', 'cheap', 'expensive', 'monthly fee'],
  ['performance', 'speed', 'fast', 'slow', 'latency', 'tokens per second', 'benchmark'],
  ['cpu', 'processor', 'cores', 'ryzen', 'threads'],
  ['gpu', 'graphics card', 'nvidia', 'cuda', 'igpu'],
  ['memory', 'ram'],
  // ai
  ['model', 'llm', 'large language model', 'language model'],
  ['download the model', 'pull', 'fetch the model'],
  ['inference', 'prompt', 'query the model', 'generate', 'run the model'],
  ['api', 'endpoint', 'rest', 'http api'],
  ['notebook', 'jupyter', 'ipynb', 'colab'],
  ['vector database', 'vector index', 'qdrant', 'embedding store'],
  // messaging
  ['chat', 'messaging', 'messages', 'im'],
  ['bridge', 'mautrix', 'puppeting'],
  ['matrix server', 'homeserver', 'synapse'],
  ['voip', 'voice call', 'calls', 'video call'],
  ['register', 'sign up', 'registration', 'create an account'],
  ['login', 'log in', 'sign in', 'authenticate', 'authentication'],
  // sharing & misc
  ['share', 'send', 'sharing'],
  ['link', 'url'],
  ['qr code', 'qr'],
  ['mnemonic', 'seed phrase', 'bip39', 'word list'],
  ['backend', 'server side', 'the server'],
  ['browser', 'client side', 'in the browser'],
  ['use case', 'use cases', 'examples', 'scenarios', 'when to use'],
  ['next steps', 'after the install', 'checklist', 'what next', 'afterwards'],
  ['troubleshoot', 'fix', 'problem', 'error', 'cannot', 'does not work', 'fails', 'workaround'],
  ['timezone', 'time zone', 'clock', 'localtime'],
  ['locale', 'language', 'keyboard layout', 'keymap'],
  ['download', 'torrent', 'mirror']
]

const stems = (text) => words(normalize(text)).map(stem)

// stem sequence → concept ids, indexed by first stem for a quick scan
const BY_FIRST = new Map()
GROUPS.forEach((group, id) => {
  for (const phrase of group) {
    const seq = stems(phrase)
    if (!seq.length) continue
    if (!BY_FIRST.has(seq[0])) BY_FIRST.set(seq[0], [])
    BY_FIRST.get(seq[0]).push({ seq, id })
  }
})

export const conceptToken = (id) => `syn${id}x`

/**
 * Concepts named in a text.
 * @returns [{ token, stems }] stems: the text's own stems that named it
 */
export function concepts(text) {
  if (!enabled) return []
  const seq = stems(text)
  const found = new Map()
  for (let i = 0; i < seq.length; i++) {
    for (const { seq: phrase, id } of BY_FIRST.get(seq[i]) || []) {
      if (phrase.every((word, k) => seq[i + k] === word)) {
        const token = conceptToken(id)
        if (!found.has(token)) found.set(token, new Set())
        phrase.forEach((word) => found.get(token).add(word))
      }
    }
  }
  return [...found].map(([token, covered]) => ({ token, stems: [...covered] }))
}

// Off switch, for measuring what the table is worth (scripts set GHOST_NO_SYNONYMS=1).
let enabled = !(typeof process !== 'undefined' && process.env?.GHOST_NO_SYNONYMS)
export const setSynonyms = (on) => (enabled = Boolean(on))

/** The text with its concept tokens appended (for BM25 and term sets). */
export const withConcepts = (text) => {
  if (!enabled) return String(text)
  const found = concepts(text)
  return found.length ? `${text} ${found.map((concept) => concept.token).join(' ')}` : String(text)
}
