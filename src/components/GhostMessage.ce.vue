<script setup>
import GIcon from './GIcon.ce.vue'

defineProps({
  message: { type: Object, required: true },
  compact: { type: Boolean, default: false }
})
const emit = defineEmits(['ask', 'action', 'go'])

const levelIcon = { warn: 'warning', info: 'info', ok: 'check_circle' }
</script>

<template>
  <div :class="['ghost-msg', { 'ghost-msg--compact': compact }]">
    <div v-if="message.title" class="ghost-msg__topic">// {{ message.title }}</div>
    <template v-for="(block, index) in message.blocks" :key="index">
      <p v-if="block.type === 'text'" class="ghost-msg__text">{{ block.text }}</p>
      <p v-else-if="block.type === 'warn'" class="ghost-msg__warn"><GIcon name="warning" size="14" /> {{ block.text }}</p>
      <div v-else-if="block.type === 'links'" class="ghost-msg__links">
        <a v-for="row in block.rows" :key="row.url" class="ghost-msg__link" :href="row.url" @click.prevent="emit('go', row.url)">
          <span class="ghost-msg__linktitle">{{ row.title }}</span>
          <span v-if="row.meta" class="ghost-msg__linkmeta">{{ row.meta }}</span>
        </a>
      </div>
      <div v-else-if="block.type === 'source'" class="ghost-msg__source">from: {{ block.heading }}</div>
      <blockquote v-else-if="block.type === 'quote'" class="ghost-msg__quote">{{ block.text }}</blockquote>
      <div v-else-if="block.type === 'code'" class="ghost-msg__code">
        <pre><code>{{ block.text }}</code></pre>
        <button type="button" class="ghost-msg__copy" title="Copy" aria-label="Copy code" @click="emit('action', { type: 'copy-text', args: { text: block.text } })">
          <GIcon name="content_copy" size="13" />
        </button>
      </div>
      <ul v-else-if="block.type === 'list'" class="ghost-msg__list">
        <li v-for="(item, i) in block.items" :key="i">{{ item }}</li>
      </ul>
      <dl v-else-if="block.type === 'kv'" class="ghost-msg__kv">
        <template v-for="(row, i) in block.rows" :key="i">
          <dt>{{ row[0] }}</dt>
          <dd>{{ row[1] }}</dd>
        </template>
      </dl>
      <div v-else-if="block.type === 'keys'" class="ghost-msg__keys">
        <button v-for="row in block.rows" :key="row.id" type="button" class="ghost-msg__keyrow" @click="emit('ask', `show 0x${row.id}`)">
          <GIcon class="ghost-msg__keyicon" :name="row.flags.includes('secret') ? 'key' : 'person'" />
          <span class="ghost-msg__keyname">{{ row.name }}<template v-if="row.isDefault"> ★</template></span>
          <span class="ghost-msg__keymail">{{ row.email }}</span>
          <span class="ghost-msg__keyid">0x{{ row.id.slice(-8).toUpperCase() }}</span>
          <span class="ghost-msg__flags">
            <span v-for="flag in row.flags" :key="flag" :class="['ghost-msg__flag', `ghost-msg__flag--${flag}`]">{{ flag }}</span>
          </span>
        </button>
      </div>
      <ul v-else-if="block.type === 'findings'" class="ghost-msg__findings">
        <li v-for="(item, i) in block.items" :key="i" :class="`ghost-msg__finding--${item.level}`">
          <GIcon :name="levelIcon[item.level]" size="14" /> {{ item.message }}
        </li>
      </ul>
    </template>
    <div v-if="message.actions?.length" class="ghost-msg__actions">
      <button
        v-for="(action, i) in message.actions"
        :key="i"
        type="button"
        :class="['g-btn', i === message.primary ? 'g-btn--primary' : 'g-btn--outline']"
        @click="emit('action', action)"
      >
        <GIcon :name="action.icon" size="14" />{{ action.label }}
      </button>
    </div>
    <div v-if="message.suggestions?.length" class="ghost-msg__chips">
      <button v-for="suggestion in message.suggestions" :key="suggestion" type="button" class="cp-chip ghost-msg__chip" @click="emit('ask', suggestion)">
        {{ suggestion }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.ghost-msg__source {
  font-family: var(--pawn-font-mono, ui-monospace, monospace);
  font-size: 0.72rem;
  letter-spacing: 0.04em;
  color: var(--pawn-neon);
  opacity: 0.85;
  margin: 2px 0 4px;
}
.ghost-msg__quote {
  margin: 0 0 8px;
  padding: 2px 0 2px 10px;
  border-left: 2px solid color-mix(in srgb, var(--pawn-ink) 25%, transparent);
  color: var(--pawn-ink);
  font-style: normal;
}
.ghost-msg__code {
  position: relative;
  margin: 0 0 8px;
}
.ghost-msg__code pre {
  margin: 0;
  padding: 8px 30px 8px 10px;
  max-height: 220px;
  overflow: auto;
  font-family: var(--pawn-font-mono, ui-monospace, monospace);
  font-size: 0.78rem;
  line-height: 1.4;
  white-space: pre;
  background: color-mix(in srgb, var(--pawn-ink) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--pawn-ink) 14%, transparent);
  border-radius: 4px;
}
.ghost-msg__copy {
  position: absolute;
  top: 4px;
  right: 4px;
  display: inline-flex;
  padding: 4px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--pawn-ink);
  opacity: 0.6;
  cursor: pointer;
}
.ghost-msg__copy:hover,
.ghost-msg__copy:focus-visible {
  opacity: 1;
  color: var(--pawn-neon);
}
.ghost-msg {
  color: var(--pawn-ink);
  border-left: 2px solid var(--pawn-neon);
  padding-left: 10px;
  line-height: 1.45;
  animation: ghost-type 0.35s steps(12, end);
}
.ghost-msg--compact {
  border-left: 0;
  padding-left: 0;
}
.ghost-msg__topic {
  color: var(--pawn-neon);
  font-weight: 700;
  margin-bottom: 4px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  font-size: 0.72rem;
}
.ghost-msg__text,
.ghost-msg__warn {
  margin: 0 0 6px;
}
.ghost-msg__warn {
  color: var(--pawn-warn);
}
.ghost-msg__list,
.ghost-msg__findings {
  margin: 0 0 6px;
  padding-left: 18px;
}
.ghost-msg__list li {
  margin-bottom: 3px;
}
.ghost-msg__findings {
  list-style: none;
  padding-left: 0;
}
.ghost-msg__findings li {
  margin-bottom: 4px;
}
.ghost-msg__finding--warn { color: var(--pawn-warn); }
.ghost-msg__finding--info { color: var(--pawn-muted); }
.ghost-msg__finding--ok { color: var(--pawn-ok); }
.ghost-msg__kv {
  display: grid;
  /* label column never takes more than 40%: long labels wrap instead of crushing the text */
  grid-template-columns: fit-content(40%) minmax(0, 1fr);
  gap: 3px 12px;
  margin: 0 0 6px;
}
.ghost-msg__kv dt { color: var(--pawn-neon); overflow-wrap: anywhere; }
/* the dock is narrow: stack label above text */
.ghost-msg--compact .ghost-msg__kv { grid-template-columns: minmax(0, 1fr); gap: 0; }
.ghost-msg--compact .ghost-msg__kv dd { margin-bottom: 6px; }
.ghost-msg__kv dd { margin: 0; overflow-wrap: break-word; }
.ghost-msg__keys {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 6px;
}
.ghost-msg__keyrow {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr) auto;
  grid-template-areas: 'icon name id' 'icon mail flags';
  align-items: center;
  gap: 0 8px;
  padding: 6px 8px;
  border: 1px solid var(--pawn-border);
  background: var(--pawn-code-bg);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.ghost-msg__keyrow:hover,
.ghost-msg__keyrow:focus-visible { border-color: var(--pawn-neon); }
.ghost-msg__keyicon { grid-area: icon; color: var(--pawn-neon); }
.ghost-msg__keyname { grid-area: name; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ghost-msg__keymail { grid-area: mail; color: var(--pawn-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ghost-msg__keyid { grid-area: id; color: var(--pawn-muted); }
.ghost-msg__flags { grid-area: flags; display: flex; gap: 4px; justify-content: flex-end; }
.ghost-msg__flag {
  font-size: 0.62rem;
  padding: 0 4px;
  border: 1px solid var(--pawn-border);
  color: var(--pawn-muted);
}
.ghost-msg__flag--secret { color: var(--pawn-neon); border-color: var(--pawn-neon); }
.ghost-msg__flag--no-pass,
.ghost-msg__flag--unsaved,
.ghost-msg__flag--expired { color: var(--pawn-warn); border-color: var(--pawn-warn); }
.ghost-msg__flag--revoked { color: var(--pawn-danger); border-color: var(--pawn-danger); }
.ghost-msg__actions,
.ghost-msg__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.ghost-msg__chip { cursor: pointer; }
.ghost-msg__links {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 6px;
}
.ghost-msg__link {
  display: flex;
  flex-direction: column;
  padding: 5px 8px;
  border: 1px solid var(--pawn-border);
  background: var(--pawn-code-bg);
  color: var(--pawn-ink);
  text-decoration: none;
}
.ghost-msg__link:hover,
.ghost-msg__link:focus-visible { border-color: var(--pawn-neon); outline: none; }
.ghost-msg__linktitle { color: var(--pawn-neon); font-weight: 700; }
.ghost-msg__linkmeta { color: var(--pawn-muted); font-size: 0.68rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ghost-msg__chip:hover { border-color: var(--pawn-neon); }
@keyframes ghost-type {
  from { clip-path: inset(0 0 100% 0); }
  to { clip-path: inset(0 0 0 0); }
}
@media (prefers-reduced-motion: reduce) {
  .ghost-msg { animation: none; }
}
</style>
