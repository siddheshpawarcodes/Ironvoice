import { _electron as electron, test, expect, type ElectronApplication, type Page } from '@playwright/test'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'

const root = path.resolve(__dirname, '../..')
const fixture = path.join(root, 'tests/fixtures/sample-resume.txt')
const modelsDir = process.env.E2E_MODELS_DIR || path.join(root, '.models')
const audio = process.env.E2E_AUDIO || ''
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ip-e2e-'))
const saveDir = path.join(tmp, 'saved')
fs.mkdirSync(saveDir)

let app: ElectronApplication
let win: Page

const nav = (label: string) => win.getByRole('button', { name: label, exact: true }).click()

test.describe.serial('Nailed It end to end', () => {
  test.beforeAll(async () => {
    const flags = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required']
    if (audio) flags.push(`--use-file-for-fake-audio-capture=${audio}`)
    app = await electron.launch({
      args: [...flags, root],
      env: { ...process.env, IP_TEST: '1', IP_USER_DATA: path.join(tmp, 'user'), IP_MODELS_DIR: modelsDir, IP_TEST_RESUME: fixture, IP_TEST_SAVE_DIR: saveDir, ELECTRON_RENDERER_URL: '' } as any
    })
    win = await app.firstWindow()
    win.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
    win.on('console', (m) => m.type() === 'error' && console.log('CONSOLE ERROR', m.text()))
  })
  test.afterAll(async () => {
    await app?.close()
  })

  test('first run shows onboarding and imports a resume', async () => {
    await expect(win.getByRole('heading', { name: 'Welcome to Nailed It' })).toBeVisible()
    await win.getByRole('combobox').first().selectOption('frontend')
    await win.getByRole('button', { name: 'Next' }).click()
    await win.getByRole('button', { name: /Choose a PDF/ }).click()
    await expect(win.getByText(/Imported sample-resume.txt: found 2 job/)).toBeVisible()
    await win.getByRole('button', { name: 'Next' }).click()
    await expect(win.getByRole('heading', { name: 'Download the AI (one time)' })).toBeVisible()
    await win.getByRole('button', { name: 'Finish setup' }).click()
    await expect(win.getByRole('heading', { name: /Good (morning|afternoon|evening), Priya/ })).toBeVisible()
  })

  test('profile page shows the parsed resume and edits persist', async () => {
    await nav('My profile')
    await expect(win.locator('input[value="Priya Sharma"]')).toBeVisible()
    await win.getByRole('tab', { name: /Experience/ }).click()
    await expect(win.locator('input[value="BrightApps Pvt Ltd"]')).toBeVisible()
    await win.getByRole('tab', { name: /Skills/ }).click()
    await expect(win.getByText('TypeScript').first()).toBeVisible()
    // add a STAR story
    await win.getByRole('tab', { name: /My stories/ }).click()
    await win.getByRole('button', { name: '+ Add a story' }).click()
    await win.getByPlaceholder('e.g. Fixed the late-night outage').fill('Cut the API response time')
    await win.getByText('Action: what did YOU do? (steps)').locator('..').locator('textarea').fill('I added Redis caching and measured the result.')
    await win.getByRole('button', { name: 'Save story' }).click()
    await expect(win.getByText('Cut the API response time')).toBeVisible()
    await win.waitForTimeout(700)
    const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'user', 'interviewpilot-data.json'), 'utf8'))
    expect(saved.profile.fullName).toBe('Priya Sharma')
    expect(saved.profile.stories).toHaveLength(1)
  })

  test('resume builder previews, scores and exports PDF and DOCX', async () => {
    await nav('Resume builder')
    const frame = win.frameLocator('iframe.preview')
    await expect(frame.locator('h1')).toHaveText('Priya Sharma')
    await win.getByText('Modern', { exact: true }).click()
    await expect(win.getByText('3. ATS check')).toBeVisible()
    await win.getByRole('button', { name: 'Download PDF' }).click()
    await expect.poll(() => fs.existsSync(path.join(saveDir, 'Priya Sharma.pdf')), { timeout: 20000 }).toBe(true)
    expect(fs.readFileSync(path.join(saveDir, 'Priya Sharma.pdf')).subarray(0, 4).toString()).toBe('%PDF')
    await win.getByRole('button', { name: 'Word (.docx)' }).click()
    await expect.poll(() => fs.existsSync(path.join(saveDir, 'Priya Sharma.docx'))).toBe(true)
    expect(fs.readFileSync(path.join(saveDir, 'Priya Sharma.docx')).subarray(0, 2).toString()).toBe('PK')
  })

  test('the exported PDF can be imported back (round trip)', async () => {
    await app.evaluate(({}, f) => { process.env.IP_TEST_RESUME = f }, path.join(saveDir, 'Priya Sharma.pdf'))
    const r = await win.evaluate(() => (window as any).api.importResume())
    expect(r.ok).toBe(true)
    expect(r.profile.fullName).toBe('Priya Sharma')
    expect(r.profile.email).toBe('priya.sharma@example.com')
    expect(r.profile.experience.length).toBeGreaterThanOrEqual(2)
    expect(r.profile.skills.length).toBeGreaterThan(5)
    expect(JSON.stringify(r.profile.experience)).toContain('Redis caching')
  })

  test('job tracker: add a job, see the match score, tailor and move it', async () => {
    await nav('Job tracker')
    await win.getByRole('button', { name: '+ Add a job' }).click()
    await win.getByText('Job title', { exact: true }).locator('..').locator('input').fill('Frontend Engineer')
    await win.getByText('Company', { exact: true }).locator('..').locator('input').fill('Acme')
    await win.locator('textarea').first().fill('Frontend Engineer\nWe need strong React and TypeScript, REST APIs, Jest testing, GraphQL and AWS. Must mentor juniors.')
    await win.getByRole('button', { name: 'Save job' }).click()
    await expect(win.getByRole('dialog', { name: 'Job details' })).toBeVisible()
    await expect(win.getByText('GraphQL').first()).toBeVisible() // listed as missing keyword
    await win.getByRole('tab', { name: 'Cover letter' }).or(win.getByRole('button', { name: 'Cover letter' })).first().click()
    await expect(win.locator('textarea').first()).toContainText('Acme')
    await win.getByRole('button', { name: 'Close' }).click()
    await expect(win.locator('.kcard', { hasText: 'Frontend Engineer' })).toBeVisible()
    await expect(win.locator('.kcard .chip', { hasText: '% match' })).toBeVisible()
  })

  test('mock interview by typing: question, score, feedback, summary, progress', async () => {
    await nav('Mock interview')
    await win.getByText('How will you answer?').locator('..').locator('select').selectOption('type')
    await win.getByText('Number of questions').locator('..').locator('select').selectOption('3')
    await win.getByRole('button', { name: 'Start interview' }).click()
    for (let i = 0; i < 3; i++) {
      await expect(win.getByText(`Question ${i + 1} of 3`)).toBeVisible()
      await win.getByLabel('Your answer').fill('First, I would explain the main idea in simple words. For example, in my last project I built a React dashboard and I reduced the API time by caching results. As a result users were happier, and in short I learned to measure first.')
      await win.getByRole('button', { name: 'Score my answer' }).click()
      await expect(win.getByText('How to improve')).toBeVisible()
      await win.getByRole('button', { name: /Next question|Finish session/ }).click()
    }
    await expect(win.getByRole('heading', { name: 'Session complete' })).toBeVisible()
    await nav('Progress')
    await expect(win.getByText('Interview readiness')).toBeVisible()
    await expect(win.getByText('3 answers · 1 session')).toBeVisible()
  })

  test('English coach simplifies text', async () => {
    await nav('English coach')
    await win.locator('textarea').first().fill('In my previous organisation I utilized React in order to facilitate the development of numerous dashboards, and subsequently improved performance.')
    await expect(win.getByText('Instant simpler version')).toBeVisible()
    await expect(win.locator('.bubble').first()).toContainText('used React to help')
  })

  test('live assistant requires consent and builds an outline from a typed question', async () => {
    await nav('Live assistant')
    await expect(win.getByText('Use this openly.')).toBeVisible()
    await expect(win.getByRole('button', { name: 'Start listening' })).toBeDisabled()
    await win.getByRole('radio', { name: /Notes only/ }).check()
    await win.getByRole('button', { name: 'Open my notes' }).click()
    await expect(win.getByText('My talking points')).toBeVisible()
    await expect(win.getByText('Cut the API response time').first()).toBeVisible()
    await win.getByRole('button', { name: '■ Stop' }).click()
  })

  test('apply & network: apply pack and a referral draft that persists', async () => {
    await nav('Apply & Network')
    await expect(win.getByText('Your passwords stay with the job sites.')).toBeVisible()
    await expect(win.getByLabel('Cover letter')).toContainText('Acme')
    await win.getByRole('tab', { name: /Referrals & people/ }).click()
    await win.getByRole('button', { name: '+ Add a person' }).click()
    await win.getByText('Name', { exact: true }).locator('..').locator('input').fill('Rahul Verma')
    await win.getByText('Company they work at').locator('..').locator('input').fill('Acme')
    await win.getByText('Their email address').locator('..').locator('input').fill('rahul@acme.com')
    await win.getByRole('button', { name: 'Save' }).click()
    await win.getByRole('button', { name: 'Write message' }).click()
    await expect(win.getByLabel('Message text')).toContainText('Hi Rahul')
    await expect(win.getByRole('button', { name: 'Open in my email app' })).toBeEnabled()
    await win.getByRole('button', { name: 'I sent it' }).click()
    await expect(win.getByLabel('Status of Rahul Verma')).toHaveValue('sent')
    await win.waitForTimeout(700)
    const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'user', 'interviewpilot-data.json'), 'utf8'))
    expect(saved.profile.contacts).toHaveLength(1)
    expect(saved.profile.contacts[0].status).toBe('sent')
    expect(saved.profile.contacts[0].followUpAt).toBeGreaterThan(Date.now())
  })

  test('settings: model list and data controls render', async () => {
    await nav('Settings')
    await expect(win.getByText('Balanced (3B)')).toBeVisible()
    await expect(win.getByText('Speech: Base (English)')).toBeVisible()
    await expect(win.getByRole('button', { name: 'Back up my data' })).toBeVisible()
  })

  test.describe('local AI end to end (needs downloaded models)', () => {
    const hasModels = fs.existsSync(path.join(modelsDir, 'qwen2.5-0.5b-instruct-q4_k_m.gguf')) && fs.existsSync(path.join(modelsDir, 'stt', 'onnx-community', 'whisper-base.en', 'config.json')) && !!audio
    test.skip(!hasModels, 'models or audio fixture not available')

    // Samples are sent straight from the WAV file: Chromium's fake microphone is silent in a hidden Electron window,
    // so the microphone-driven checks run in the website e2e (headless Chromium) instead.
    test('speech to text hears a spoken question and the LLM writes text, through the real IPC path', async () => {
      const buf = fs.readFileSync(audio)
      const i = buf.indexOf('data') + 8
      const samples: number[] = []
      for (let k = i; k + 1 < buf.length; k += 2) samples.push(buf.readInt16LE(k) / 32768)
      const r = await win.evaluate(async (arr) => {
        await (window as any).api.saveSettings({ llmModel: 'qwen2.5-0.5b', sttModel: 'whisper-base.en' })
        const t = await (window as any).api.aiTranscribe(new Float32Array(arr))
        const g = await (window as any).api.aiGenerate({ system: 'You are a coach.', user: 'In one sentence: why is practice useful for interviews?', maxTokens: 40 })
        return { t, g }
      }, samples)
      expect(r.t.ok).toBe(true)
      expect(r.t.text.toLowerCase()).toMatch(/thread|process/)
      expect(r.g.ok).toBe(true)
      expect(r.g.text.length).toBeGreaterThan(10)
    })
  })
})
