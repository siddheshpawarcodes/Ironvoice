import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Static website build (GitHub Pages): `npm run build:web` -> dist-web/
export default defineConfig({
  root: resolve('src/web'),
  base: './', // works at the root of a domain and under /repo-name/
  publicDir: resolve('src/web/public'),
  plugins: [react()],
  resolve: { alias: { '@shared': resolve('src/shared'), '@': resolve('src/renderer/src') } },
  worker: { format: 'es' },
  build: { outDir: resolve('dist-web'), emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 4000 },
  server: { host: '127.0.0.1', port: 5174 }
})
