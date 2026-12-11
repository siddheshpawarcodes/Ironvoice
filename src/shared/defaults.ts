import type { AppData, Settings } from './types'
import { emptyProfile } from './resumeParse'
import { DEFAULT_LLM, DEFAULT_STT } from './models'

export function defaultSettings(): Settings {
  return {
    onboarded: false,
    theme: 'light',
    llmModel: DEFAULT_LLM,
    sttModel: DEFAULT_STT,
    silenceMs: 1100,
    speakQuestions: true,
    micDeviceId: '',
    unloadAfterMin: 10,
    llmThreads: 0
  }
}

export function defaultData(): AppData {
  return { version: 1, profile: emptyProfile(), jobs: [], sessions: [], settings: defaultSettings(), srs: {} }
}

/** Merge saved data over the defaults so older files keep working when new fields are added. */
export function normalizeData(raw: Partial<AppData> | null | undefined): AppData {
  const d = defaultData()
  if (!raw) return d
  return {
    ...d,
    ...raw,
    profile: { ...d.profile, ...(raw.profile || {}) },
    settings: { ...d.settings, ...(raw.settings || {}) },
    jobs: raw.jobs || [],
    sessions: raw.sessions || [],
    srs: raw.srs || {}
  }
}
