// The browser implementation of `window.api` (see src/shared/api.ts). The desktop app implements the same interface in
// Electron's main process. Everything here runs on the visitor's own device: data lives in this browser's storage,
// the AI models are downloaded once into the browser cache, and nothing is sent to any server of ours.
import type { Api, ApiResult, GenerateRequest } from '../shared/api'
import type { AiStatus, AppData, Job, ModelInfo, PracticeSession, Profile, Settings } from '../shared/types'
import { MODEL_CATALOG, modelSpec } from '../shared/models'
import { defaultData, normalizeData } from '../shared/defaults'
import { parseResume } from '../shared/resumeParse'
import { updateSrs } from '../shared/engine'
import { download, docxBlob, pickFile, printHtml, readResumeFile } from './files'
import { llmCancel, llmDelete, llmDownload, llmEnsure, llmGenerate, llmInstalled, llmLoadedId, llmUnload } from './llm'

const KEY = 'interviewpilot-data-v1'
const BASE = new URL('./', document.baseURI).href

// ---------- data ----------
let data: AppData = (() => {
  try {
    return normalizeData(JSON.parse(localStorage.getItem(KEY) || 'null'))
  } catch {
    return defaultData()
  }
})()
let timer: ReturnType<typeof setTimeout> | null = null
function flush() {
  if (timer) clearTimeout(timer)
  timer = null
  try {
    localStorage.setItem(KEY, JSON.stringify(data))
  } catch {
    /* storage full or blocked: keep working in memory */
  }
}
function save() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(flush, 250)
}
addEventListener('pagehide', flush)
navigator.storage?.persist?.().catch(() => {})

// ---------- events ----------
type Cb<T> = (v: T) => void
const progressCbs = new Set<Cb<{ id: string; pct: number; doneMB?: number }>>()
const statusCbs = new Set<Cb<AiStatus>>()
const chunkCbs = new Set<Cb<{ streamId: string; text: string }>>()
const sub = <T,>(set: Set<Cb<T>>, cb: Cb<T>) => {
  set.add(cb)
  return () => void set.delete(cb)
}
let downloading: { id: string; pct: number } | null = null
let busy = false
const status = (): AiStatus => ({ llmLoaded: llmLoadedId(), sttLoaded: sttLoadedId, busy, downloading })
const emitStatus = () => statusCbs.forEach((c) => c(status()))

// ---------- speech worker ----------
let worker: Worker | null = null
let sttLoadedId: string | null = null
let seq = 0
const pendingRpc = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; onProgress?: (pct: number) => void }>()
function sttWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./stt.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e) => {
    const m = e.data
    const p = pendingRpc.get(m.id)
    if (!p) return
    if (m.type === 'progress') p.onProgress?.(m.pct)
    else if (m.type === 'done') {
      pendingRpc.delete(m.id)
      p.resolve(m)
    } else if (m.type === 'error') {
      pendingRpc.delete(m.id)
      p.reject(new Error(m.error))
    }
  }
  worker.onerror = (e) => {
    for (const [, p] of pendingRpc) p.reject(new Error(e.message || 'The speech engine stopped unexpectedly.'))
    pendingRpc.clear()
    worker = null
    sttLoadedId = null
  }
  return worker
}
function rpc<T = any>(msg: Record<string, unknown>, onProgress?: (pct: number) => void, transfer: Transferable[] = []): Promise<T> {
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    pendingRpc.set(id, { resolve, reject, onProgress })
    sttWorker().postMessage({ ...msg, id }, transfer)
  })
}

async function sttCacheKeys(repo: string): Promise<Request[]> {
  try {
    const c = await caches.open('transformers-cache')
    return (await c.keys()).filter((r) => r.url.includes(`/${repo}/`))
  } catch {
    return []
  }
}
const sttInstalled = async (repo: string) => (await sttCacheKeys(repo)).filter((r) => r.url.endsWith('.onnx')).length >= 2

async function sttEnsure(id: string, onProgress?: (pct: number) => void) {
  const spec = modelSpec(id)
  if (!spec?.repo) throw new Error('Unknown speech model.')
  if (sttLoadedId === id) return
  await rpc({ type: 'load', repo: spec.repo, base: BASE }, onProgress)
  sttLoadedId = id
}

// ---------- helpers ----------
const ok = <T extends object>(o: T) => ({ ok: true as const, ...o })
const fail = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e)
  return { ok: false as const, error: m === 'NOT_INSTALLED' ? 'The model is not downloaded yet.' : m, code: m === 'NOT_INSTALLED' ? ('NOT_INSTALLED' as const) : undefined }
}
const deviceGb = () => Math.max(2, Number((navigator as any).deviceMemory) || 8)

export const webApi: Api = {
  async getData() {
    return data
  },
  async saveProfile(p: Profile) {
    data.profile = { ...p, updatedAt: Date.now() }
    save()
  },
  async saveSettings(s: Partial<Settings>) {
    data.settings = { ...data.settings, ...s }
    save()
    return data.settings
  },
  async saveJob(j: Job) {
    const i = data.jobs.findIndex((x) => x.id === j.id)
    if (i >= 0) data.jobs[i] = j
    else data.jobs.unshift(j)
    save()
  },
  async deleteJob(id: string) {
    data.jobs = data.jobs.filter((j) => j.id !== id)
    save()
  },
  async saveSession(s: PracticeSession) {
    const i = data.sessions.findIndex((x) => x.id === s.id)
    if (i >= 0) data.sessions[i] = s
    else data.sessions.push(s)
    let srs = data.srs
    for (const a of s.answers) srs = updateSrs(srs, a, s.startedAt)
    data.srs = srs
    save()
  },
  async clearSrs() {
    data.srs = {}
    save()
  },
  async appInfo() {
    return {
      version: '1.0.0',
      platform: 'web',
      arch: (navigator.platform || 'browser').toLowerCase(),
      totalGb: deviceGb(),
      freeGb: Math.round(deviceGb() * 0.5 * 10) / 10,
      dataDir: 'this browser (private to this device)',
      modelsDir: 'this browser (cached once)'
    }
  },

  async importResume() {
    try {
      const f = await pickFile('.pdf,.docx,.txt,.md')
      if (!f) return { ok: false, canceled: true } as const
      const text = await readResumeFile(f)
      return ok({ profile: parseResume(text), fileName: f.name }) as ApiResult<{ profile: Profile; fileName: string }>
    } catch (e) {
      return fail(e)
    }
  },
  async parseResumeText(text: string) {
    return parseResume(String(text || ''))
  },
  async exportPdf(html: string, name: string) {
    try {
      await printHtml(html, name)
      return { ok: true, path: 'choose “Save as PDF” in the print window' }
    } catch (e) {
      return fail(e)
    }
  },
  async exportDocx(p: Profile, name: string) {
    try {
      download(await docxBlob(p), `${name}.docx`)
      return { ok: true, path: `${name}.docx (your Downloads folder)` }
    } catch (e) {
      return fail(e)
    }
  },
  async exportText(text: string, name: string) {
    download(new Blob([text], { type: 'text/plain;charset=utf-8' }), name)
    return { ok: true, path: `${name} (your Downloads folder)` }
  },
  async backupData() {
    download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'interviewpilot-backup.json')
    return { ok: true, path: 'interviewpilot-backup.json (your Downloads folder)' }
  },
  async restoreData() {
    try {
      const f = await pickFile('.json')
      if (!f) return { ok: false }
      const raw = JSON.parse(await f.text())
      if (!raw || raw.version !== 1 || !raw.profile) throw new Error('This is not an Ironvoice backup file.')
      data = normalizeData(raw)
      flush()
      return { ok: true }
    } catch (e) {
      return fail(e)
    }
  },
  async deleteAllData() {
    data = defaultData()
    flush()
  },
  async openExternal(url: string) {
    if (/^mailto:/.test(url)) window.location.href = url
    else if (/^https:\/\//.test(url)) window.open(url, '_blank', 'noopener,noreferrer')
  },

  async aiModels() {
    const models: ModelInfo[] = await Promise.all(
      MODEL_CATALOG.map(async (m) => {
        const { url, file, repo, ...info } = m
        return { ...info, installed: m.kind === 'llm' ? await llmInstalled(m) : await sttInstalled(m.repo!) }
      })
    )
    return { models, totalGb: deviceGb(), freeGb: Math.round(deviceGb() * 0.5 * 10) / 10 }
  },
  async aiStatus() {
    return status()
  },
  async aiDownload(id: string) {
    const spec = modelSpec(id)
    if (!spec) return { ok: false, error: 'Unknown model.' }
    if (downloading) return { ok: false, error: 'Another download is already running.' }
    downloading = { id, pct: 0 }
    emitStatus()
    const report = (pct: number, doneMB?: number) => {
      downloading = { id, pct }
      progressCbs.forEach((c) => c({ id, pct, doneMB }))
    }
    try {
      if (spec.kind === 'llm') await llmDownload(spec, report)
      else await sttEnsure(id, (pct) => report(pct))
      report(100)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    } finally {
      downloading = null
      emitStatus()
    }
  },
  async aiDelete(id: string) {
    const spec = modelSpec(id)
    if (!spec) return
    if (spec.kind === 'llm') await llmDelete(spec)
    else {
      if (sttLoadedId === id) {
        await rpc({ type: 'unload' }).catch(() => {})
        sttLoadedId = null
      }
      const c = await caches.open('transformers-cache')
      for (const r of await sttCacheKeys(spec.repo!)) await c.delete(r)
    }
    emitStatus()
  },
  async aiEnsure(what) {
    try {
      busy = true
      emitStatus()
      const s = data.settings
      if (what.llm) {
        const spec = modelSpec(s.llmModel)!
        await llmEnsure(spec, BASE, s.llmThreads)
      }
      if (what.stt) await sttEnsure(s.sttModel)
      return { ok: true }
    } catch (e) {
      return fail(e)
    } finally {
      busy = false
      emitStatus()
    }
  },
  async aiGenerate(req: GenerateRequest) {
    try {
      const s = data.settings
      await llmEnsure(modelSpec(s.llmModel)!, BASE, s.llmThreads)
      busy = true
      emitStatus()
      const r = await llmGenerate(req, req.streamId ? (text) => chunkCbs.forEach((c) => c({ streamId: req.streamId!, text })) : undefined)
      return { ok: true, text: r.text, tokPerSec: r.tokPerSec, aborted: r.aborted }
    } catch (e) {
      return fail(e)
    } finally {
      busy = false
      emitStatus()
    }
  },
  async aiCancel() {
    llmCancel()
  },
  async aiTranscribe(samples: Float32Array) {
    try {
      await sttEnsure(data.settings.sttModel)
      const copy = new Float32Array(samples)
      const r = await rpc<{ text: string; ms: number }>({ type: 'transcribe', samples: copy }, undefined, [copy.buffer])
      return { ok: true, text: r.text, ms: r.ms }
    } catch (e) {
      return fail(e)
    }
  },
  async aiUnload() {
    await llmUnload()
    if (worker) {
      worker.terminate()
      worker = null
      sttLoadedId = null
    }
    emitStatus()
  },

  // On the web the browser itself asks for permission (microphone, or "share tab audio"); the page's own consent step still comes first.
  async liveConsent() {},
  async setAlwaysOnTop() {},

  onAiProgress: (cb) => sub(progressCbs, cb),
  onAiStatus: (cb) => sub(statusCbs, cb),
  onAiChunk: (cb) => sub(chunkCbs, cb)
}
