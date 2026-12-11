import { utilityProcess, app, type UtilityProcess, type WebContents } from 'electron'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { MODEL_CATALOG, modelSpec } from '../shared/models'
import type { AiStatus, ModelInfo } from '../shared/types'

interface Pending {
  resolve: (v: any) => void
  reject: (e: Error) => void
  onChunk?: (t: string) => void
}

/**
 * Owns the AI worker (a separate OS process, so a crash or out-of-memory never takes the UI down, and
 * killing it gives all the RAM back). Models load lazily and unload after a period of inactivity.
 */
export class AiManager {
  private proc: UtilityProcess | null = null
  private ready: Promise<void> | null = null
  private n = 0
  private pending = new Map<number, Pending>()
  private idleTimer: NodeJS.Timeout | null = null
  private llm: string | null = null
  private stt: string | null = null
  private downloading: { id: string; pct: number } | null = null
  private busy = 0
  private idleMin = 10
  listeners = new Set<WebContents>()
  readonly modelsDir: string

  constructor(modelsDir: string) {
    this.modelsDir = modelsDir
    fs.mkdirSync(modelsDir, { recursive: true })
  }

  private workerPath(): string {
    // packaged: resources/app.asar.unpacked/...; dev: project folder
    const candidates = [
      path.join(process.resourcesPath || '', 'app.asar.unpacked', 'src', 'worker', 'ai-worker.mjs'),
      path.join(process.resourcesPath || '', 'worker', 'ai-worker.mjs'),
      path.join(app.getAppPath(), 'src', 'worker', 'ai-worker.mjs'),
      path.join(__dirname, '../../src/worker/ai-worker.mjs')
    ]
    for (const c of candidates) if (fs.existsSync(c)) return c
    throw new Error('AI worker file is missing from the installation.')
  }

  private emit(channel: string, payload: unknown) {
    for (const w of this.listeners) if (!w.isDestroyed()) w.send(channel, payload)
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready
    this.ready = new Promise<void>((resolve, reject) => {
      const p = utilityProcess.fork(this.workerPath(), [], { serviceName: 'Nailed It AI', stdio: 'pipe', env: { ...process.env, IP_MODELS_DIR: this.modelsDir } as any })
      this.proc = p
      p.stderr?.on('data', (d) => console.error('[ai]', String(d).trim()))
      p.stdout?.on('data', (d) => console.log('[ai]', String(d).trim()))
      const timeout = setTimeout(() => reject(new Error('AI worker did not start.')), 20000)
      p.on('message', (m: any) => {
        if (m.type === 'ready') {
          clearTimeout(timeout)
          resolve()
        } else if (m.type === 'result') {
          const pd = this.pending.get(m.reqId)
          if (!pd) return
          this.pending.delete(m.reqId)
          m.error ? pd.reject(new Error(m.error)) : pd.resolve(m.result)
        } else if (m.type === 'chunk') {
          this.pending.get(m.reqId)?.onChunk?.(m.text)
        } else if (m.type === 'progress') {
          this.downloading = m.pct >= 100 ? null : { id: m.id, pct: m.pct }
          this.emit('ai:progress', { id: m.id, pct: m.pct, doneMB: m.doneMB })
        }
      })
      p.on('exit', () => {
        for (const [, pd] of this.pending) pd.reject(new Error('The AI engine stopped unexpectedly. Try again.'))
        this.pending.clear()
        this.proc = null
        this.ready = null
        this.llm = null
        this.stt = null
        this.emit('ai:status', this.status())
      })
    }).then(async () => {
      await this.raw('init', { dir: this.modelsDir })
    })
    return this.ready
  }

  private raw<T = any>(type: string, payload?: unknown, onChunk?: (t: string) => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (!this.proc) return reject(new Error('AI engine is not running.'))
      const reqId = ++this.n
      this.pending.set(reqId, { resolve, reject, onChunk })
      this.proc.postMessage({ type, reqId, payload })
    })
  }

  private async call<T = any>(type: string, payload?: unknown, onChunk?: (t: string) => void): Promise<T> {
    await this.start()
    this.touch()
    this.busy++
    this.emit('ai:status', this.status())
    try {
      return await this.raw<T>(type, payload, onChunk)
    } finally {
      this.busy--
      this.touch()
      this.emit('ai:status', this.status())
    }
  }

  setIdleMinutes(m: number) {
    this.idleMin = m
    this.touch()
  }

  private touch() {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    if (this.idleMin > 0 && (this.llm || this.stt) && !this.busy) {
      this.idleTimer = setTimeout(() => this.unloadAll(), this.idleMin * 60000)
    }
  }

  async unloadAll() {
    if (!this.proc) return
    try {
      await this.raw('llmUnload')
      await this.raw('sttUnload')
    } catch {
      /* ignore */
    }
    this.llm = null
    this.stt = null
    this.emit('ai:status', this.status())
  }

  status(): AiStatus {
    return { llmLoaded: this.llm, sttLoaded: this.stt, busy: this.busy > 0, downloading: this.downloading }
  }

  async models(): Promise<{ models: ModelInfo[]; totalGb: number; freeGb: number }> {
    const files = this.safeFiles()
    const models: ModelInfo[] = []
    for (const m of MODEL_CATALOG) {
      let installed = false
      if (m.kind === 'llm') installed = !!m.file && files.includes(m.file)
      else installed = !!m.repo && fs.existsSync(path.join(this.modelsDir, 'stt', m.repo, 'config.json')) && fs.existsSync(path.join(this.modelsDir, 'stt', m.repo, 'onnx'))
      const { url: _u, file: _f, repo: _r, ...info } = m
      models.push({ ...info, installed })
    }
    return { models, totalGb: Math.round((os.totalmem() / 1073741824) * 10) / 10, freeGb: Math.round((os.freemem() / 1073741824) * 10) / 10 }
  }

  private safeFiles(): string[] {
    try {
      return fs.readdirSync(this.modelsDir)
    } catch {
      return []
    }
  }

  async download(id: string): Promise<void> {
    const spec = modelSpec(id)
    if (!spec) throw new Error('Unknown model')
    if (spec.kind === 'llm') {
      await this.call('download', { id, url: spec.url, file: spec.file, sizeMB: spec.sizeMB })
    } else {
      // speech models download through transformers.js on first load
      this.downloading = { id, pct: 0 }
      try {
        await this.call('sttLoad', { id, repo: spec.repo })
        this.stt = id
      } finally {
        this.downloading = null
      }
    }
    this.emit('ai:progress', { id, pct: 100 })
    this.emit('ai:status', this.status())
  }

  async deleteModel(id: string): Promise<void> {
    const spec = modelSpec(id)
    if (!spec) return
    if (spec.kind === 'llm' && spec.file) {
      if (this.llm === id) await this.call('llmUnload').then(() => (this.llm = null))
      await this.call('deleteFile', { file: spec.file })
    } else if (spec.repo) {
      if (this.stt === id) await this.call('sttUnload').then(() => (this.stt = null))
      fs.rmSync(path.join(this.modelsDir, 'stt', spec.repo), { recursive: true, force: true })
    }
  }

  async ensureLlm(id: string, threads = 0): Promise<void> {
    if (this.llm === id) return
    const spec = modelSpec(id)
    if (!spec || spec.kind !== 'llm') throw new Error('Unknown language model')
    if (!this.safeFiles().includes(spec.file!)) throw new Error('NOT_INSTALLED')
    await this.call('llmLoad', { id, file: spec.file, threads: threads || undefined })
    this.llm = id
  }

  async ensureStt(id: string): Promise<void> {
    if (this.stt === id) return
    const spec = modelSpec(id)
    if (!spec || spec.kind !== 'stt') throw new Error('Unknown speech model')
    await this.call('sttLoad', { id, repo: spec.repo })
    this.stt = id
  }

  async generate(
    req: { system?: string; user: string; maxTokens?: number; temperature?: number; jsonSchema?: object },
    onChunk?: (t: string) => void
  ): Promise<{ text: string; tokPerSec: number; aborted: boolean }> {
    return this.call('llmGenerate', { ...req, stream: !!onChunk }, onChunk)
  }

  cancel() {
    if (this.proc) this.raw('llmCancel').catch(() => {})
  }

  async transcribe(samples: Float32Array): Promise<{ text: string; ms: number; audioSec: number }> {
    return this.call('sttTranscribe', { samples })
  }

  shutdown() {
    try {
      this.proc?.kill()
    } catch {
      /* ignore */
    }
  }
}
