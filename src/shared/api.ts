import type { AiStatus, AppData, Job, ModelInfo, PracticeSession, Profile, Settings } from './types'

export interface GenerateRequest {
  system?: string
  user: string
  maxTokens?: number
  temperature?: number
  jsonSchema?: object
  /** When set, text chunks are pushed to the renderer on the 'ai:chunk' channel tagged with this id. */
  streamId?: string
}

export interface ApiError {
  error: string
  code?: 'NOT_INSTALLED' | 'BUSY' | 'FAILED'
}

export type ApiResult<T> = ({ ok: true } & T) | ({ ok: false } & ApiError)

export interface AppInfo {
  version: string
  platform: string
  arch: string
  totalGb: number
  freeGb: number
  dataDir: string
  modelsDir: string
}

/** Everything the renderer can ask the main process to do. Mirrors preload/index.ts. */
export interface Api {
  getData(): Promise<AppData>
  saveProfile(p: Profile): Promise<void>
  saveSettings(s: Partial<Settings>): Promise<Settings>
  saveJob(j: Job): Promise<void>
  deleteJob(id: string): Promise<void>
  saveSession(s: PracticeSession): Promise<void>
  clearSrs(): Promise<void>
  appInfo(): Promise<AppInfo>

  importResume(): Promise<ApiResult<{ profile: Profile; fileName: string }> | { ok: false; canceled: true }>
  parseResumeText(text: string): Promise<Profile>
  exportPdf(html: string, name: string): Promise<{ ok: boolean; path?: string; error?: string }>
  exportDocx(p: Profile, name: string): Promise<{ ok: boolean; path?: string; error?: string }>
  exportText(text: string, name: string): Promise<{ ok: boolean; path?: string; error?: string }>
  backupData(): Promise<{ ok: boolean; path?: string }>
  restoreData(): Promise<{ ok: boolean; error?: string }>
  deleteAllData(): Promise<void>
  openExternal(url: string): Promise<void>

  aiModels(): Promise<{ models: ModelInfo[]; totalGb: number; freeGb: number }>
  aiStatus(): Promise<AiStatus>
  aiDownload(id: string): Promise<{ ok: boolean; error?: string }>
  aiDelete(id: string): Promise<void>
  aiEnsure(what: { llm?: boolean; stt?: boolean }): Promise<{ ok: boolean; error?: string; code?: string }>
  aiGenerate(req: GenerateRequest): Promise<{ ok: boolean; text?: string; tokPerSec?: number; error?: string; code?: string; aborted?: boolean }>
  aiCancel(): Promise<void>
  aiTranscribe(samples: Float32Array): Promise<{ ok: boolean; text?: string; ms?: number; error?: string; code?: string }>
  aiUnload(): Promise<void>

  /** The live assistant must be explicitly enabled by the candidate before any audio can be captured. */
  liveConsent(granted: boolean): Promise<void>
  setAlwaysOnTop(on: boolean): Promise<void>

  onAiProgress(cb: (p: { id: string; pct: number; doneMB?: number }) => void): () => void
  onAiStatus(cb: (s: AiStatus) => void): () => void
  onAiChunk(cb: (c: { streamId: string; text: string }) => void): () => void
}

declare global {
  interface Window {
    api: Api
  }
}
