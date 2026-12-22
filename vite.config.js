import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

// ES module build. The shell (tab, prompt, panel) is the entry; the engine and its
// classifier model are a dynamic import, so pages only download them when GHOST is used.
export default defineConfig({
  plugins: [vue({ customElement: true })],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production')
  },
  build: {
    target: 'es2022',
    // app build (not lib mode) so the ES output is fully minified
    rollupOptions: {
      input: resolve(__dirname, 'src/main.js'),
      preserveEntrySignatures: false,
      output: { entryFileNames: 'wc-ghost.js', chunkFileNames: 'ghost-[name]-[hash].js' }
    },
    copyPublicDir: false
  },
  test: {
    environment: 'jsdom'
  }
})
