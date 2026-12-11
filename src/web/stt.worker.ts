/// <reference lib="webworker" />
// Speech-to-text in a Web Worker (Whisper through transformers.js + ONNX Runtime Web, WebAssembly on the CPU).
import { pipeline, env } from '@huggingface/transformers'

type Msg =
  | { type: 'load'; id: number; repo: string; base: string }
  | { type: 'transcribe'; id: number; samples: Float32Array }
  | { type: 'unload'; id: number }

let asr: any = null
let loadedRepo = ''
let chain: Promise<unknown> = Promise.resolve()
const post = (m: unknown) => (self as unknown as Worker).postMessage(m)

/** Whisper hallucinates these on silence / noise. Drop them. */
function cleanWhisper(t: string): string {
  const junk = /^(\[.*?\]|\(.*?\)|\*.*?\*|thanks for watching[.!]?|thank you for watching[.!]?|you|\.+|bye[.!]?)$/i
  const cleaned = t.replace(/\[(?:BLANK_AUDIO|MUSIC|NOISE|SILENCE)[^\]]*\]/gi, ' ').replace(/\s+/g, ' ').trim()
  return junk.test(cleaned) ? '' : cleaned
}

function configure(base: string) {
  env.allowLocalModels = false
  env.useBrowserCache = true
  const wasm = (env.backends.onnx as any)?.wasm
  if (wasm) {
    // Our own copies, so nothing is fetched from a CDN at run time.
    wasm.wasmPaths = { mjs: `${base}ort/ort-wasm-simd-threaded.mjs`, wasm: `${base}ort/ort-wasm-simd-threaded.wasm` }
    wasm.numThreads = (self as any).crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)) : 1
  }
}

async function load(repo: string, base: string, id: number) {
  if (asr && loadedRepo === repo) return
  configure(base)
  const progress = (p: any) => {
    if (p.status === 'progress' && typeof p.progress === 'number') post({ type: 'progress', id, pct: Math.round(p.progress), file: p.file })
  }
  let lastErr: unknown = null
  for (const dtype of ['q8', undefined] as const) {
    try {
      asr = await pipeline('automatic-speech-recognition', repo, { device: 'wasm', dtype, progress_callback: progress } as any)
      lastErr = null
      break
    } catch (e) {
      lastErr = e
    }
  }
  if (lastErr || !asr) throw lastErr || new Error('Could not load the speech model.')
  loadedRepo = repo
  try {
    await asr(new Float32Array(8000), { chunk_length_s: 30 }) // warm-up
  } catch {
    /* ignore */
  }
}

self.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data
  chain = chain.then(async () => {
    try {
      if (m.type === 'load') {
        await load(m.repo, m.base, m.id)
        post({ type: 'done', id: m.id })
      } else if (m.type === 'transcribe') {
        if (!asr) throw new Error('Speech model is not loaded.')
        const t0 = performance.now()
        const out: any = await asr(m.samples, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: false })
        const text = (Array.isArray(out) ? out.map((o: any) => o.text).join(' ') : out.text || '').replace(/\s+/g, ' ').trim()
        post({ type: 'done', id: m.id, text: cleanWhisper(text), ms: Math.round(performance.now() - t0) })
      } else if (m.type === 'unload') {
        try {
          await asr?.dispose?.()
        } catch {
          /* ignore */
        }
        asr = null
        loadedRepo = ''
        post({ type: 'done', id: m.id })
      }
    } catch (err: any) {
      post({ type: 'error', id: m.id, error: err?.message || String(err) })
    }
  })
}
