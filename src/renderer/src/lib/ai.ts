import type { GenerateRequest } from '@shared/api'

let seq = 0

export interface GenResult {
  ok: boolean
  text: string
  error?: string
  code?: string
  tokPerSec?: number
}

/** Stream a local-LLM completion. `onText` gets the full text so far after each chunk. */
export async function generate(req: Omit<GenerateRequest, 'streamId'>, onText?: (full: string) => void): Promise<GenResult> {
  const streamId = onText ? `s${++seq}` : undefined
  let acc = ''
  const off = onText
    ? window.api.onAiChunk((c) => {
        if (c.streamId === streamId) {
          acc += c.text
          onText(acc)
        }
      })
    : () => {}
  try {
    const r = await window.api.aiGenerate({ ...req, streamId })
    return { ok: r.ok, text: r.text ?? acc, error: r.error, code: r.code, tokPerSec: r.tokPerSec }
  } finally {
    off()
  }
}

export function friendlyAiError(r: { error?: string; code?: string }): string {
  if (r.code === 'NOT_INSTALLED') return 'The AI model is not downloaded yet. Open Settings > AI models and download one (about 2 GB, once).'
  return r.error || 'The AI engine had a problem. Try again.'
}

export function bulletsOf(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter((l) => l.length > 3)
}
