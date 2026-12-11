// End-to-end check of the AI worker under plain Node: download -> load -> generate / transcribe.
// Usage: node scripts/worker-selftest.mjs --dir <modelsDir> [--llm qwen2.5-0.5b] [--stt whisper-tiny.en] [--wav file.wav]
import { fork } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith('--') ? [...a, [x.slice(2), arr[i + 1]]] : a), []))
const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..')
const dir = args.dir || path.join(root, '.models')
const { MODEL_CATALOG } = await import(path.join(root, 'src/shared/models.ts'))

const w = fork(path.join(root, 'src/worker/ai-worker.mjs'), [], { serialization: 'advanced', stdio: ['inherit', 'inherit', 'inherit', 'ipc'] })
let n = 0
const pending = new Map()
let lastPct = -10
w.on('message', (m) => {
  if (m.type === 'result') {
    const p = pending.get(m.reqId)
    pending.delete(m.reqId)
    m.error ? p.reject(new Error(m.error)) : p.resolve(m.result)
  } else if (m.type === 'progress') {
    if (m.pct - lastPct >= 10 || m.pct === 100) { lastPct = m.pct; process.stdout.write(`  [${m.id}] ${m.pct}%\n`) }
  } else if (m.type === 'chunk') process.stdout.write(m.text)
})
const call = (type, payload) => new Promise((resolve, reject) => { const reqId = ++n; pending.set(reqId, { resolve, reject }); w.send({ type, reqId, payload }) })

const ok = (c, msg) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${msg}`); if (!c) process.exitCode = 1 }

try {
  const info = await call('init', { dir })
  console.log('init', info)

  if (args.llm) {
    const spec = MODEL_CATALOG.find((m) => m.id === args.llm)
    console.log(`\n== LLM ${spec.id} ==`)
    await call('download', { id: spec.id, url: spec.url, file: spec.file, sizeMB: spec.sizeMB })
    const loaded = await call('llmLoad', { id: spec.id, file: spec.file })
    console.log('loaded', loaded)
    const t0 = Date.now()
    process.stdout.write('stream: ')
    const r = await call('llmGenerate', {
      system: 'You are a concise interview coach. Use simple English.',
      user: 'Interview question: What is the difference between a process and a thread?\nGive 3 short bullet points the candidate could say. Start each with "- ".',
      maxTokens: 120, temperature: 0.3
    })
    console.log(`\n-> ${r.tokens} tokens, ${r.tokPerSec.toFixed(1)} tok/s, ${Date.now() - t0} ms`)
    ok(r.text.length > 30 && /-/.test(r.text), 'LLM produced bullet text')
    const j = await call('llmGenerate', {
      system: 'Extract data as JSON.', user: 'The candidate is Priya, a React developer with 3 years of experience. Return her name and years.', maxTokens: 60, stream: false,
      jsonSchema: { type: 'object', properties: { name: { type: 'string' }, years: { type: 'number' } }, required: ['name', 'years'] }
    })
    const parsed = JSON.parse(j.text)
    ok(parsed.name && typeof parsed.years === 'number', `JSON-constrained output parsed: ${j.text}`)
    // cancellation
    const gen = call('llmGenerate', { user: 'Write a very long story about a dragon.', maxTokens: 400, stream: false })
    setTimeout(() => call('llmCancel'), 700)
    const c = await gen
    ok(c.aborted === true && c.tokens < 400, `generation can be cancelled (${c.tokens} tokens)`)
    console.log('status', await call('status'))
    await call('llmUnload')
  }

  if (args.stt) {
    const spec = MODEL_CATALOG.find((m) => m.id === args.stt)
    console.log(`\n== STT ${spec.id} ==`)
    const l = await call('sttLoad', { id: spec.id, repo: spec.repo })
    console.log('loaded', l)
    if (args.wav) {
      const buf = fs.readFileSync(args.wav)
      // minimal PCM16 mono 16 kHz WAV reader
      const dataIdx = buf.indexOf('data') + 8
      const samples = new Float32Array((buf.length - dataIdx) / 2)
      for (let i = 0; i < samples.length; i++) samples[i] = buf.readInt16LE(dataIdx + i * 2) / 32768
      const t = await call('sttTranscribe', { samples })
      console.log(`transcript (${t.audioSec.toFixed(1)}s audio in ${t.ms} ms): "${t.text}"`)
      ok(args.expect ? t.text.toLowerCase().includes(args.expect.toLowerCase()) : t.text.length > 5, `transcript contains "${args.expect || '...'}"`)
      const silence = await call('sttTranscribe', { samples: new Float32Array(16000 * 2) })
      ok(silence.text === '' || silence.text.length < 25, `silence transcribes to nothing useful ("${silence.text}")`)
    }
    await call('sttUnload')
  }
} catch (e) {
  console.error('ERROR', e)
  process.exitCode = 1
} finally {
  await call('shutdown').catch(() => {})
}
