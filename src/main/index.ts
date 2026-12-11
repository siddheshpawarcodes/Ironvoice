import { app, BrowserWindow, dialog, ipcMain, session, shell, desktopCapturer } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { Store, defaultData } from './store'
import { AiManager } from './ai'
import { htmlToPdf, profileToDocx, readResumeFile } from './files'
import { parseResume } from '../shared/resumeParse'
import { updateSrs } from '../shared/engine'
import type { Job, PracticeSession, Profile, Settings } from '../shared/types'
import type { GenerateRequest } from '../shared/api'

const isDev = !app.isPackaged && !!process.env['ELECTRON_RENDERER_URL']
const testMode = process.env.IP_TEST === '1'
if (process.env.IP_USER_DATA) app.setPath('userData', process.env.IP_USER_DATA)

let win: BrowserWindow | null = null
let store: Store
let ai: AiManager
/** Live audio capture is refused until the candidate has ticked the consent box in the live assistant. */
let liveConsent = false

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: store.get().settings.theme === 'dark' ? '#1A1A1D' : '#F7EEE5',
    title: 'Ironvoice',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      backgroundThrottling: !process.env.IP_TEST
    }
  })
  // IMPORTANT: this window is a normal, fully visible and capturable window. There is deliberately no
  // setContentProtection(), no hiding from the taskbar and no process disguise: the app is transparent by design.
  // Automated tests (IP_TEST) keep the window hidden so they never steal focus from the developer.
  if (!process.env.IP_TEST) win.once('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://') && !url.startsWith(process.env['ELECTRON_RENDERER_URL'] || 'file://')) e.preventDefault()
  })
  ai.listeners.add(win.webContents)
  win.on('closed', () => {
    win = null
  })
  if (isDev) win.loadURL(process.env['ELECTRON_RENDERER_URL']!)
  else win.loadFile(path.join(__dirname, '../renderer/index.html'))
}

function setupPermissions() {
  const ses = session.defaultSession
  // Only the microphone, and only for our own pages.
  ses.setPermissionRequestHandler((_wc, permission, cb, details) => {
    const ours = details.requestingUrl.startsWith('file://') || details.requestingUrl.startsWith(process.env['ELECTRON_RENDERER_URL'] || 'file://')
    cb(ours && (permission === 'media' || permission === 'display-capture'))
  })
  ses.setPermissionCheckHandler((_wc, permission) => permission === 'media' || permission === 'display-capture')
  // System audio ("loopback") for the live assistant: only after explicit consent, and only audio is used.
  ses.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      if (!liveConsent) return callback(null) // explicit denial: no consent, no capture
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } })
        callback({ video: sources[0], audio: 'loopback' })
      } catch {
        callback(null)
      }
    },
    { useSystemPicker: false }
  )
}

const ok = <T extends object>(o: T) => ({ ok: true as const, ...o })
const fail = (e: unknown, code?: string) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e), code })

function errCode(e: unknown): string | undefined {
  const m = e instanceof Error ? e.message : ''
  return m === 'NOT_INSTALLED' ? 'NOT_INSTALLED' : undefined
}

async function saveDialog(defaultName: string, filters: Electron.FileFilter[]) {
  if (testMode && process.env.IP_TEST_SAVE_DIR) return path.join(process.env.IP_TEST_SAVE_DIR, defaultName)
  const r = await dialog.showSaveDialog(win!, { defaultPath: path.join(app.getPath('documents'), defaultName), filters })
  return r.canceled ? null : r.filePath
}

function registerIpc() {
  ipcMain.handle('data:get', () => store.get())
  ipcMain.handle('profile:save', (_e, p: Profile) => void store.update((d) => void (d.profile = { ...p, updatedAt: Date.now() })))
  ipcMain.handle('settings:save', (_e, s: Partial<Settings>) => {
    const d = store.update((x) => void (x.settings = { ...x.settings, ...s }))
    ai.setIdleMinutes(d.settings.unloadAfterMin)
    return d.settings
  })
  ipcMain.handle('jobs:save', (_e, j: Job) =>
    void store.update((d) => {
      const i = d.jobs.findIndex((x) => x.id === j.id)
      if (i >= 0) d.jobs[i] = j
      else d.jobs.unshift(j)
    })
  )
  ipcMain.handle('jobs:delete', (_e, id: string) => void store.update((d) => void (d.jobs = d.jobs.filter((j) => j.id !== id))))
  ipcMain.handle('session:save', (_e, s: PracticeSession) =>
    void store.update((d) => {
      const i = d.sessions.findIndex((x) => x.id === s.id)
      if (i >= 0) d.sessions[i] = s
      else d.sessions.push(s)
      let srs = d.srs
      for (const a of s.answers) srs = updateSrs(srs, a, s.startedAt)
      d.srs = srs
    })
  )
  ipcMain.handle('srs:clear', () => void store.update((d) => void (d.srs = {})))
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    totalGb: Math.round((os.totalmem() / 1073741824) * 10) / 10,
    freeGb: Math.round((os.freemem() / 1073741824) * 10) / 10,
    dataDir: app.getPath('userData'),
    modelsDir: ai.modelsDir
  }))

  // ----- resume import / export -----
  ipcMain.handle('resume:import', async () => {
    try {
      let file: string | undefined
      if (testMode && process.env.IP_TEST_RESUME) file = process.env.IP_TEST_RESUME
      else {
        const r = await dialog.showOpenDialog(win!, { title: 'Choose your resume', properties: ['openFile'], filters: [{ name: 'Resume', extensions: ['pdf', 'docx', 'txt', 'md'] }] })
        if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true }
        file = r.filePaths[0]
      }
      const text = await readResumeFile(file)
      return ok({ profile: parseResume(text), fileName: path.basename(file) })
    } catch (e) {
      return fail(e)
    }
  })
  ipcMain.handle('resume:parseText', (_e, text: string) => parseResume(String(text || '')))
  ipcMain.handle('export:pdf', async (_e, html: string, name: string) => {
    try {
      const out = await saveDialog(`${name}.pdf`, [{ name: 'PDF', extensions: ['pdf'] }])
      if (!out) return { ok: false }
      await htmlToPdf(html, out)
      return { ok: true, path: out }
    } catch (e) {
      return fail(e)
    }
  })
  ipcMain.handle('export:docx', async (_e, p: Profile, name: string) => {
    try {
      const out = await saveDialog(`${name}.docx`, [{ name: 'Word document', extensions: ['docx'] }])
      if (!out) return { ok: false }
      await profileToDocx(p, out)
      return { ok: true, path: out }
    } catch (e) {
      return fail(e)
    }
  })
  ipcMain.handle('export:text', async (_e, text: string, name: string) => {
    try {
      const out = await saveDialog(name, [{ name: 'Text', extensions: ['txt'] }])
      if (!out) return { ok: false }
      fs.writeFileSync(out, text, 'utf8')
      return { ok: true, path: out }
    } catch (e) {
      return fail(e)
    }
  })
  ipcMain.handle('data:backup', async () => {
    const out = await saveDialog('interviewpilot-backup.json', [{ name: 'Backup', extensions: ['json'] }])
    if (!out) return { ok: false }
    fs.writeFileSync(out, JSON.stringify(store.get(), null, 2))
    return { ok: true, path: out }
  })
  ipcMain.handle('data:restore', async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Backup', extensions: ['json'] }] })
    if (r.canceled || !r.filePaths[0]) return { ok: false }
    try {
      const raw = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'))
      if (!raw || raw.version !== 1 || !raw.profile) throw new Error('This is not an Ironvoice backup file.')
      store.replace({ ...defaultData(), ...raw })
      store.flush()
      return { ok: true }
    } catch (e) {
      return fail(e)
    }
  })
  ipcMain.handle('data:deleteAll', () => {
    store.replace(defaultData())
    store.flush()
  })
  ipcMain.handle('shell:open', (_e, url: string) => {
    if (/^(https:\/\/|mailto:)/.test(url)) return shell.openExternal(url)
  })

  // ----- local AI -----
  ipcMain.handle('ai:models', () => ai.models())
  ipcMain.handle('ai:status', () => ai.status())
  ipcMain.handle('ai:download', async (_e, id: string) => {
    try {
      await ai.download(id)
      return { ok: true }
    } catch (e) {
      return fail(e)
    }
  })
  ipcMain.handle('ai:delete', (_e, id: string) => ai.deleteModel(id))
  ipcMain.handle('ai:ensure', async (_e, what: { llm?: boolean; stt?: boolean }) => {
    try {
      const s = store.get().settings
      if (what.llm) await ai.ensureLlm(s.llmModel, s.llmThreads)
      if (what.stt) await ai.ensureStt(s.sttModel)
      return { ok: true }
    } catch (e) {
      return fail(e, errCode(e))
    }
  })
  ipcMain.handle('ai:generate', async (e, req: GenerateRequest) => {
    try {
      const s = store.get().settings
      await ai.ensureLlm(s.llmModel, s.llmThreads)
      const sender = e.sender
      const r = await ai.generate(req, req.streamId ? (text) => !sender.isDestroyed() && sender.send('ai:chunk', { streamId: req.streamId, text }) : undefined)
      return { ok: true, text: r.text, tokPerSec: r.tokPerSec, aborted: r.aborted }
    } catch (err) {
      return fail(err, errCode(err))
    }
  })
  ipcMain.handle('ai:cancel', () => ai.cancel())
  ipcMain.handle('ai:transcribe', async (_e, samples: Float32Array) => {
    try {
      const s = store.get().settings
      await ai.ensureStt(s.sttModel)
      const r = await ai.transcribe(samples)
      return { ok: true, text: r.text, ms: r.ms }
    } catch (err) {
      return fail(err, errCode(err))
    }
  })
  ipcMain.handle('ai:unload', () => ai.unloadAll())

  ipcMain.handle('live:consent', (_e, granted: boolean) => {
    liveConsent = !!granted
  })
  ipcMain.handle('window:onTop', (_e, on: boolean) => win?.setAlwaysOnTop(!!on, 'floating'))
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()
else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  app.whenReady().then(() => {
    if (process.env.IP_TEST) app.dock?.hide()
    store = new Store(path.join(app.getPath('userData'), 'interviewpilot-data.json'))
    ai = new AiManager(process.env.IP_MODELS_DIR || path.join(app.getPath('userData'), 'models'))
    ai.setIdleMinutes(store.get().settings.unloadAfterMin)
    setupPermissions()
    registerIpc()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  app.on('before-quit', () => {
    store?.flush()
    ai?.shutdown()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
