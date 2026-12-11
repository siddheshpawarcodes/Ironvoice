import { create } from 'zustand'
import type { AiStatus, AppData, Job, PracticeSession, Profile, Settings } from '@shared/types'

export type Page = 'home' | 'profile' | 'resume' | 'jobs' | 'network' | 'practice' | 'coach' | 'live' | 'progress' | 'settings'

interface State {
  data: AppData | null
  ai: AiStatus
  page: Page
  params: Record<string, any>
  toast: string | null
  load(): Promise<void>
  go(page: Page, params?: Record<string, any>): void
  say(msg: string): void
  saveProfile(p: Profile): void
  saveSettings(s: Partial<Settings>): Promise<void>
  saveJob(j: Job): Promise<void>
  deleteJob(id: string): Promise<void>
  saveSession(s: PracticeSession): Promise<void>
}

let profileTimer: ReturnType<typeof setTimeout> | null = null
let toastTimer: ReturnType<typeof setTimeout> | null = null

export const useStore = create<State>((set, get) => ({
  data: null,
  ai: { llmLoaded: null, sttLoaded: null, busy: false, downloading: null },
  page: 'home',
  params: {},
  toast: null,
  async load() {
    const data = await window.api.getData()
    document.documentElement.dataset.theme = data.settings.theme
    set({ data, ai: await window.api.aiStatus() })
    window.api.onAiStatus((ai) => set({ ai }))
  },
  go(page, params = {}) {
    set({ page, params })
  },
  say(msg) {
    set({ toast: msg })
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => set({ toast: null }), 3500)
  },
  saveProfile(p) {
    const d = get().data
    if (!d) return
    set({ data: { ...d, profile: { ...p, updatedAt: Date.now() } } })
    if (profileTimer) clearTimeout(profileTimer)
    profileTimer = setTimeout(() => window.api.saveProfile(get().data!.profile), 400)
  },
  async saveSettings(s) {
    const d = get().data
    if (!d) return
    const settings = await window.api.saveSettings(s)
    if (s.theme) document.documentElement.dataset.theme = s.theme
    set({ data: { ...get().data!, settings } })
  },
  async saveJob(j) {
    await window.api.saveJob(j)
    const d = get().data!
    const jobs = d.jobs.some((x) => x.id === j.id) ? d.jobs.map((x) => (x.id === j.id ? j : x)) : [j, ...d.jobs]
    set({ data: { ...d, jobs } })
  },
  async deleteJob(id) {
    await window.api.deleteJob(id)
    const d = get().data!
    set({ data: { ...d, jobs: d.jobs.filter((j) => j.id !== id) } })
  },
  async saveSession(s) {
    await window.api.saveSession(s)
    set({ data: await window.api.getData() })
  }
}))
