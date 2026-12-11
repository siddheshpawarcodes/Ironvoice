// AI worker: runs the local language model (llama.cpp via node-llama-cpp) and speech recognition
// (Whisper via transformers.js / onnxruntime). It is a plain ES-module Node script so it can run
//  - as an Electron utilityProcess (own memory space, can be killed to free RAM), and
//  - under plain `node` for tests (scripts/worker-selftest.mjs).
// Everything runs on this machine. The only network access is downloading model files when the user asks.

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { Readable } from 'node:stream'
import { pipeline as streamPipeline } from 'node:stream/promises'

const port = process.parentPort
  ? process.parentPort
  : { on: (ev, fn) => process.on(ev, (m) => fn({ data: m })), postMessage: (m) => process.send && process.send(m) }

const send = (m) => port.postMessage(m)
let modelsDir = process.env.IP_MODELS_DIR || path.join(os.homedir(), '.interviewpilot-models')
let sttCache = path.join(modelsDir, 'stt')

// ---------------- LLM ----------------
let llamaMod = null
let llama = null
let llmModel = null
let llmContext = null
let llmId = null
let currentAbort = null
let genChain = Promise.resolve()

async function getLlamaInstance(opts) {
  if (!llamaMod) llamaMod = await import('node-llama-cpp')
  if (!llama) {
    // CPU by default: integrated GPUs often share system RAM and add instability on 8 GB machines.
    llama = await llamaMod.getLlama({ gpu: opts.gpu ? 'auto' : false, build: 'never', progressLogs: false })
  }
  return llama
}

async function llmLoad({ id, file, contextSize = 3072, threads, gpu = false }) {
  if (llmId === id && llmModel) return { id, reused: true }
  await llmUnload()
  const modelPath = path.join(modelsDir, file)
  if (!fs.existsSync(modelPath)) throw new Error(`Model file not found: ${file}. Download it first in Settings.`)
  const l = await getLlamaInstance({ gpu })
  const t0 = Date.now()
  llmModel = await l.loadModel({ modelPath, useMmap: true })
  llmContext = await llmModel.createContext({ contextSize, threads: threads || Math.max(2, Math.min(8, os.cpus().length - 2)), batchSize: 512 })
  llmId = id
  return { id, loadMs: Date.now() - t0 }
}

async function llmUnload() {
  try { if (llmContext) await llmContext.dispose() } catch {}
  try { if (llmModel) await llmModel.dispose() } catch {}
  llmContext = null
  llmModel = null
  llmId = null
  return { ok: true }
}

function runGeneration(req, reqId) {
  const job = genChain.then(async () => {
    if (!llmContext) throw new Error('Language model is not loaded.')
    const { system, user, maxTokens = 220, temperature = 0.4, stream = true, jsonSchema = null } = req
    const ac = new AbortController()
    currentAbort = ac
    const sequence = llmContext.getSequence()
    const session = new llamaMod.LlamaChatSession({ contextSequence: sequence, systemPrompt: system || undefined })
    let grammar
    if (jsonSchema) grammar = await llama.createGrammarForJsonSchema(jsonSchema)
    let tokens = 0
    const t0 = Date.now()
    try {
      const text = await session.prompt(user, {
        maxTokens,
        temperature,
        topP: 0.9,
        repeatPenalty: { penalty: 1.1, lastTokens: 64 },
        grammar,
        signal: ac.signal,
        stopOnAbortSignal: true,
        onTextChunk: (chunk) => {
          tokens++
          if (stream) send({ type: 'chunk', reqId, text: chunk })
        }
      })
      return { text: text.trim(), tokens, ms: Date.now() - t0, tokPerSec: tokens / Math.max(0.001, (Date.now() - t0) / 1000), aborted: ac.signal.aborted }
    } catch (err) {
      // Cancelling (user moved on, new question arrived) is normal, not an error.
      if (ac.signal.aborted) return { text: '', tokens, ms: Date.now() - t0, tokPerSec: 0, aborted: true }
      throw err
    } finally {
      currentAbort = null
      try { session.dispose({ disposeSequence: true }) } catch { try { sequence.dispose() } catch {} }
    }
  })
  genChain = job.catch(() => {})
  return job
}

// ---------------- Speech to text ----------------
function explainNative(e) {
  const m = e && e.message ? e.message : String(e)
  if (/onnxruntime_binding|specified module could not be found|dlopen|VCRUNTIME|MSVCP/i.test(m)) {
    return 'The speech engine could not start. On Windows, install the free "Microsoft Visual C++ Redistributable (x64)" from Microsoft, then restart Nailed It. (' + m.slice(0, 120) + ')'
  }
  if (/fetch|ENOTFOUND|network|getaddrinfo/i.test(m)) return 'Could not download the speech model. Check your internet connection and try again.'
  return m
}

let asr = null
let asrId = null
let tfMod = null

async function sttLoad({ id, repo }) {
  if (asr && asrId === id) return { id, reused: true }
  await sttUnload()
  if (!tfMod) tfMod = await import('@huggingface/transformers')
  tfMod.env.cacheDir = sttCache
  tfMod.env.allowLocalModels = false
  tfMod.env.allowRemoteModels = true
  fs.mkdirSync(sttCache, { recursive: true })
  const t0 = Date.now()
  const progress_callback = (p) => {
    if (p && p.status === 'progress' && typeof p.progress === 'number') send({ type: 'progress', id, pct: Math.round(p.progress), file: p.file })
  }
  let lastErr
  for (const dtype of ['q8', undefined]) {
    try {
      asr = await tfMod.pipeline('automatic-speech-recognition', repo, { device: 'cpu', dtype, progress_callback })
      lastErr = null
      break
    } catch (e) {
      lastErr = e
    }
  }
  if (lastErr || !asr) throw new Error(explainNative(lastErr))
  asrId = id
  // warm-up: the first real transcription is noticeably slower otherwise
  try { await asr(new Float32Array(8000), { chunk_length_s: 30 }) } catch {}
  return { id, loadMs: Date.now() - t0 }
}

async function sttUnload() {
  try { if (asr && asr.dispose) await asr.dispose() } catch {}
  asr = null
  asrId = null
  return { ok: true }
}

let sttChain = Promise.resolve()
function sttTranscribe(samples) {
  const job = sttChain.then(async () => {
    if (!asr) throw new Error('Speech model is not loaded.')
    const audio = samples instanceof Float32Array ? samples : new Float32Array(samples)
    const t0 = Date.now()
    const out = await asr(audio, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: false })
    const text = (Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text || '').replace(/\s+/g, ' ').trim()
    return { text: cleanWhisper(text), ms: Date.now() - t0, audioSec: audio.length / 16000 }
  })
  sttChain = job.catch(() => {})
  return job
}

/** Whisper hallucinates these on silence / noise. Drop them. */
function cleanWhisper(t) {
  const junk = /^(\[.*?\]|\(.*?\)|\*.*?\*|thanks for watching[.!]?|thank you for watching[.!]?|you|\.+|bye[.!]?)$/i
  const cleaned = t.replace(/\[(?:BLANK_AUDIO|MUSIC|NOISE|SILENCE)[^\]]*\]/gi, ' ').replace(/\s+/g, ' ').trim()
  return junk.test(cleaned) ? '' : cleaned
}

// ---------------- Downloads ----------------
const downloading = new Set()
async function downloadFile({ id, url, file, sizeMB }) {
  const dest = path.join(modelsDir, file)
  if (fs.existsSync(dest)) return { id, already: true }
  if (downloading.has(id)) throw new Error('Already downloading this model.')
  downloading.add(id)
  fs.mkdirSync(modelsDir, { recursive: true })
  const part = dest + '.part'
  try {
    let start = fs.existsSync(part) ? fs.statSync(part).size : 0
    let res = await fetch(url, { headers: start ? { Range: `bytes=${start}-` } : {}, redirect: 'follow' })
    if (res.status === 416) { // already complete
      fs.renameSync(part, dest)
      return { id, ok: true }
    }
    if (!res.ok && res.status !== 206) throw new Error(`Download failed (HTTP ${res.status}). Check your internet connection.`)
    if (start && res.status === 200) start = 0 // server ignored Range: restart
    const total = start + Number(res.headers.get('content-length') || (sizeMB || 0) * 1024 * 1024)
    let done = start
    let last = 0
    const out = fs.createWriteStream(part, { flags: start ? 'a' : 'w' })
    const src = Readable.fromWeb(res.body)
    src.on('data', (c) => {
      done += c.length
      const now = Date.now()
      if (now - last > 400) {
        last = now
        send({ type: 'progress', id, pct: total ? Math.min(99, Math.round((done / total) * 100)) : 0, doneMB: Math.round(done / 1048576) })
      }
    })
    await streamPipeline(src, out)
    if (total && Math.abs(fs.statSync(part).size - total) > 1024) throw new Error('Download was incomplete. Please try again.')
    fs.renameSync(part, dest)
    send({ type: 'progress', id, pct: 100, doneMB: Math.round(total / 1048576) })
    return { id, ok: true }
  } finally {
    downloading.delete(id)
  }
}

function installedFiles() {
  const out = {}
  try { for (const f of fs.readdirSync(modelsDir)) out[f] = fs.statSync(path.join(modelsDir, f)).size } catch {}
  return out
}

function sttInstalled(repo) {
  // transformers.js caches under <cacheDir>/<repo>/...
  return fs.existsSync(path.join(sttCache, repo, 'config.json')) && fs.existsSync(path.join(sttCache, repo, 'onnx'))
}

// ---------------- Message loop ----------------
const handlers = {
  async init({ dir }) {
    if (dir) { modelsDir = dir; sttCache = path.join(dir, 'stt') }
    fs.mkdirSync(modelsDir, { recursive: true })
    return { modelsDir, cpus: os.cpus().length, totalGb: Math.round((os.totalmem() / 1073741824) * 10) / 10, freeGb: Math.round((os.freemem() / 1073741824) * 10) / 10 }
  },
  async status() {
    return { llm: llmId, stt: asrId, files: installedFiles(), downloading: Array.from(downloading), freeGb: Math.round((os.freemem() / 1073741824) * 10) / 10, rssMB: Math.round(process.memoryUsage().rss / 1048576) }
  },
  llmLoad,
  llmUnload,
  async llmGenerate(req, reqId) { return runGeneration(req, reqId) },
  async llmCancel() { if (currentAbort) currentAbort.abort(); return { ok: true } },
  sttLoad,
  sttUnload,
  async sttTranscribe({ samples }) { return sttTranscribe(samples) },
  async sttInstalled({ repo }) { return { installed: sttInstalled(repo) } },
  download: downloadFile,
  async deleteFile({ file }) {
    const p = path.join(modelsDir, file)
    if (path.dirname(p) !== modelsDir) throw new Error('Invalid file')
    if (fs.existsSync(p)) fs.unlinkSync(p)
    return { ok: true }
  },
  // SIGKILL avoids native static destructors (onnxruntime) aborting noisily at exit
  async shutdown() { await llmUnload(); await sttUnload(); setTimeout(() => process.kill(process.pid, 'SIGKILL'), 80); return { ok: true } }
}

port.on('message', async (e) => {
  const msg = e && e.data !== undefined ? e.data : e
  if (!msg || typeof msg !== 'object' || !msg.type) return
  const { type, reqId, payload } = msg
  const h = handlers[type]
  if (!h) return send({ type: 'result', reqId, error: `Unknown request: ${type}` })
  try {
    const result = await h(payload || {}, reqId)
    send({ type: 'result', reqId, result })
  } catch (err) {
    send({ type: 'result', reqId, error: err && err.message ? err.message : String(err) })
  }
})

send({ type: 'ready' })
