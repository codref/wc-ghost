<script setup>
// Tiny stroke icon set (no icon font): unknown names render nothing.
const PATHS = {
  terminal: 'M3 5h18v14H3z M7 9l3 3-3 3 M12 15h5',
  close: 'M6 6l12 12 M18 6L6 18',
  send: 'M4 12l16-8-6 16-2-6z M12 14l8-10',
  open_in_full: 'M14 4h6v6 M20 4l-7 7 M10 20H4v-6 M4 20l7-7',
  close_fullscreen: 'M4 14h6v6 M10 14l-7 7 M20 10h-6V4 M14 10l7-7',
  warning: 'M12 3l10 18H2z M12 10v5 M12 18v.5',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 11v6 M12 7.5v.5',
  check_circle: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M8 12l3 3 5-6',
  check: 'M5 12l5 5 9-10',
  key: 'M8 10a4 4 0 1 0 0 .1 M12 10h9 M18 10v3 M21 10v3',
  vpn_key: 'M8 10a4 4 0 1 0 0 .1 M12 10h9 M18 10v3 M21 10v3',
  person: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M4 21c1-4 4-6 8-6s7 2 8 6',
  person_add: 'M10 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M2 21c1-4 4-6 8-6 M18 14v7 M14.5 17.5h7',
  open_in_new: 'M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6',
  play_arrow: 'M8 5l11 7-11 7z',
  chevron_left: 'M15 5l-7 7 7 7',
  chevron_right: 'M9 5l7 7-7 7',
  search: 'M10 4a6 6 0 1 0 0 12a6 6 0 1 0 0-12 M15 15l5 5',
  travel_explore: 'M10 4a6 6 0 1 0 0 12a6 6 0 1 0 0-12 M15 15l5 5',
  tour: 'M5 21V4 M5 4h11l-2 4 2 4H5',
  lock: 'M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3',
  lock_open: 'M6 11h12v9H6z M8 11V8a4 4 0 0 1 7.5-2',
  verified: 'M12 3l3 2 3.5.5.5 3.5 2 3-2 3-.5 3.5-3.5.5-3 2-3-2-3.5-.5-.5-3.5-2-3 2-3 .5-3.5L9 5z M8.5 12l2.5 2.5 4.5-5',
  help_outline: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7v.5 M12 17v.5',
  content_copy: 'M8 8h12v12H8z M4 16V4h12',
  content_paste: 'M7 5H5v16h14V5h-2 M9 3h6v4H9z',
  save: 'M5 4h11l3 3v13H5z M8 4v5h7V4 M8 20v-6h8v6',
  backup: 'M12 16V6 M8 10l4-4 4 4 M4 18h16',
  star: 'M12 3l2.8 6 6.2.6-4.7 4.2 1.4 6.2L12 17l-5.7 3 1.4-6.2L3 9.6 9.2 9z',
  add_moderator: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M12 9v6 M9 12h6',
  password: 'M3 8h18v8H3z M7 12h.1 M11 12h.1 M15 12h.1',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  article: 'M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5'
}
defineProps({ name: { type: String, default: '' }, size: { type: [Number, String], default: 16 } })
</script>

<template>
  <svg v-if="PATHS[name]" class="g-icon" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="PATHS[name]" />
  </svg>
</template>

<style>
.g-icon { flex-shrink: 0; vertical-align: -0.2em; }
</style>
