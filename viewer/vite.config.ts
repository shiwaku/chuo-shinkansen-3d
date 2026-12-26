import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig(({ mode }) => {
  const local = mode === 'localdata'
  return {
    base: './',
    optimizeDeps: { exclude: ['maplibre-gl'] },
    resolve: {
      alias: {
        '#model': fileURLToPath(
          new URL(local ? '../data/local.json' : '../data/model.json', import.meta.url)
        ),
      },
    },
    server: { fs: { allow: ['.', '../data/model.json', '../data/terrain.json'] } },
    build: {
      outDir: local ? 'dist-local' : 'dist',
      target: 'es2022',
      modulePreload: false,
      cssCodeSplit: false,
      license: { fileName: 'licenses.md' },
      rolldownOptions: { output: { codeSplitting: false } },
      chunkSizeWarningLimit: 10500,
    },
  }
})
