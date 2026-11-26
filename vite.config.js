import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
const here = (p) => fileURLToPath(new URL(p, import.meta.url))
export default defineConfig({
  root: here('./web'),
  build: {
    outDir: here('./dist'), emptyOutDir: true,
    rollupOptions: { output: { manualChunks: (id) => id.includes('/node_modules/maplibre-gl/') ? 'maplibre' : undefined } },
  },
})
