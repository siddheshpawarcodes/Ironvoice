// Copies the third-party runtime files the website needs into src/web/public (served as-is, no CDN at run time).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pub = path.join(root, 'src/web/public')
const copy = (from, to) => {
  fs.mkdirSync(path.dirname(path.join(pub, to)), { recursive: true })
  fs.copyFileSync(path.join(root, from), path.join(pub, to))
  console.log('copied', to, Math.round(fs.statSync(path.join(pub, to)).size / 1024), 'KB')
}
copy('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', 'ort/ort-wasm-simd-threaded.wasm')
copy('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs', 'ort/ort-wasm-simd-threaded.mjs')
copy('node_modules/@wllama/wllama/esm/wasm/wllama.wasm', 'wllama/wllama.wasm')
copy('node_modules/coi-serviceworker/coi-serviceworker.min.js', 'coi-serviceworker.js')
