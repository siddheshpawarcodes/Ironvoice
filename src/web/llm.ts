// The language model in the browser: llama.cpp compiled to WebAssembly (wllama) running the same GGUF models as the desktop app.
import { Wllama, CacheManager, LoggerWithoutDebug } from '@wllama/wllama'
import type { ModelSpec } from '../shared/models'
import type { GenerateRequest } from '../shared/api'

const cache = new CacheManager()
let wllama: Wllama | null = null
let loadedId: string | null = null
let abort: AbortController | null = null
let chain: Promise<unknown> = Promise.resolve()

export const llmLoadedId = () => loadedId

function newWllama(base: string) {
  return new Wllama({ default: `${base}wllama/wllama.wasm` }, { logger: LoggerWithoutDebug })
}

export async function llmInstalled(spec: ModelSpec): Promise<boolean> {
  try {
    const name = await cache.getNameFromURL(spec.url!)
    const size = await cache.getSize(name)
    return size >= spec.sizeMB * 1024 * 1024 * 0.9
  } catch {
    return false
  }
}

export async function llmDownload(spec: ModelSpec, onProgress: (pct: number, doneMB: number) => void) {
  await cache.download(spec.url!, {
    progressCallback: ({ loaded, total }) => onProgress(total ? Math.round((loaded / total) * 100) : 0, Math.round(loaded / 1048576))
  })
}

export async function llmDelete(spec: ModelSpec) {
  const name = await cache.getNameFromURL(spec.url!)
  await cache.delete(name)
  if (loadedId === spec.id) await llmUnload()
}

export async function llmEnsure(spec: ModelSpec, base: string, threads: number, onProgress?: (pct: number) => void) {
  if (wllama && loadedId === spec.id && wllama.isModelLoaded()) return
  await llmUnload()
  if (!(await llmInstalled(spec))) throw new Error('NOT_INSTALLED')
  const w = newWllama(base)
  await w.loadModelFromUrl(spec.url!, {
    n_ctx: 3072,
    n_threads: threads > 0 ? threads : undefined,
    progressCallback: ({ loaded, total }: { loaded: number; total: number }) => onProgress?.(total ? Math.round((loaded / total) * 100) : 0)
  } as any)
  wllama = w
  loadedId = spec.id
}

export async function llmUnload() {
  try {
    await wllama?.exit()
  } catch {
    /* ignore */
  }
  wllama = null
  loadedId = null
}

export function llmCancel() {
  abort?.abort()
}

export function llmGenerate(req: GenerateRequest, onChunk?: (t: string) => void): Promise<{ text: string; tokPerSec: number; aborted: boolean }> {
  const job = chain.then(async () => {
    if (!wllama) throw new Error('The language model is not loaded.')
    abort = new AbortController()
    const t0 = performance.now()
    let text = ''
    let tokens = 0
    const messages: any[] = []
    if (req.system) messages.push({ role: 'system', content: req.system })
    messages.push({ role: 'user', content: req.user })
    try {
      const stream: any = await wllama.createChatCompletion({
        messages,
        stream: true,
        max_tokens: req.maxTokens ?? 256,
        temperature: req.temperature ?? 0.4,
        abortSignal: abort.signal,
        ...(req.jsonSchema ? { response_format: { type: 'json_schema', json_schema: { name: 'out', schema: req.jsonSchema } } } : {})
      } as any)
      for await (const chunk of stream) {
        const d = chunk?.choices?.[0]?.delta?.content
        if (d) {
          text += d
          tokens++
          onChunk?.(d)
        }
      }
    } catch (e) {
      if (abort?.signal.aborted) return { text, tokPerSec: 0, aborted: true }
      throw e
    } finally {
      abort = null
    }
    const sec = (performance.now() - t0) / 1000
    return { text: text.trim(), tokPerSec: sec > 0 ? Math.round((tokens / sec) * 10) / 10 : 0, aborted: false }
  })
  chain = job.catch(() => {})
  return job
}
