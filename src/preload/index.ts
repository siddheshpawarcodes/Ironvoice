import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/api'

const inv = (ch: string, ...a: unknown[]) => ipcRenderer.invoke(ch, ...a)
const sub = <T>(ch: string, cb: (p: T) => void) => {
  const h = (_: unknown, p: T) => cb(p)
  ipcRenderer.on(ch, h)
  return () => ipcRenderer.removeListener(ch, h)
}

const api: Api = {
  getData: () => inv('data:get'),
  saveProfile: (p) => inv('profile:save', p),
  saveSettings: (s) => inv('settings:save', s),
  saveJob: (j) => inv('jobs:save', j),
  deleteJob: (id) => inv('jobs:delete', id),
  saveSession: (s) => inv('session:save', s),
  clearSrs: () => inv('srs:clear'),
  appInfo: () => inv('app:info'),

  importResume: () => inv('resume:import'),
  parseResumeText: (t) => inv('resume:parseText', t),
  exportPdf: (html, name) => inv('export:pdf', html, name),
  exportDocx: (p, name) => inv('export:docx', p, name),
  exportText: (t, name) => inv('export:text', t, name),
  backupData: () => inv('data:backup'),
  restoreData: () => inv('data:restore'),
  deleteAllData: () => inv('data:deleteAll'),
  openExternal: (u) => inv('shell:open', u),

  aiModels: () => inv('ai:models'),
  aiStatus: () => inv('ai:status'),
  aiDownload: (id) => inv('ai:download', id),
  aiDelete: (id) => inv('ai:delete', id),
  aiEnsure: (w) => inv('ai:ensure', w),
  aiGenerate: (r) => inv('ai:generate', r),
  aiCancel: () => inv('ai:cancel'),
  aiTranscribe: (samples) => inv('ai:transcribe', samples),
  aiUnload: () => inv('ai:unload'),

  liveConsent: (g) => inv('live:consent', g),
  setAlwaysOnTop: (on) => inv('window:onTop', on),

  onAiProgress: (cb) => sub('ai:progress', cb),
  onAiStatus: (cb) => sub('ai:status', cb),
  onAiChunk: (cb) => sub('ai:chunk', cb)
}

contextBridge.exposeInMainWorld('api', api)
