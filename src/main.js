import { defineCustomElement } from 'vue'
import GhostShell from './components/GhostShell.ce.vue'
import { boot } from './api.js'

boot()
if (!customElements.get('wc-ghost')) customElements.define('wc-ghost', defineCustomElement(GhostShell))
