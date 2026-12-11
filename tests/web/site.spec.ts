import { chromium, test, expect, type BrowserContext, type Page } from '@playwright/test'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'

const URL = 'http://127.0.0.1:4173/'
const root = path.resolve(__dirname, '../..')
const fixture = path.join(root, 'tests/fixtures/sample-resume.txt')
const audio = process.env.E2E_AUDIO || ''
const profileDir = process.env.E2E_WEB_PROFILE || fs.mkdtempSync(path.join(os.tmpdir(), 'ip-web-'))
const withAi = !!process.env.E2E_WEB_AI

let ctx: BrowserContext
let page: Page
const errors: string[] = []
const nav = (label: string) => page.getByRole('button', { name: label, exact: true }).click()

test.describe.serial('Nailed It website (headless Chromium)', () => {
  test.beforeAll(async () => {
    const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required']
    if (audio) args.push(`--use-file-for-fake-audio-capture=${audio}`)
    ctx = await chromium.launchPersistentContext(profileDir, { headless: true, args, acceptDownloads: true, permissions: ['microphone'] })
    page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()))
    // record what would be printed (the PDF export prints a hidden iframe)
    await page.addInitScript(() => {
      ;(window as any).__printed = []
      new MutationObserver((muts) => {
        for (const m of muts) m.addedNodes.forEach((n: any) => n.tagName === 'IFRAME' && n.srcdoc && n.srcdoc.includes('<h1') && (window as any).__printed.push(n.srcdoc))
      }).observe(document, { childList: true, subtree: true })
    })
    await page.goto(URL)
    await page.waitForFunction(() => (window as any).crossOriginIsolated === true, null, { timeout: 30000 })
    await page.evaluate(() => localStorage.clear())
    await page.reload()
  })
  test.afterAll(async () => {
    console.log('PAGE ERRORS:', JSON.stringify(errors))
    await ctx?.close()
  })

  test('onboarding imports a resume from a chosen file', async () => {
    await expect(page.getByRole('heading', { name: 'Welcome to Nailed It' })).toBeVisible()
    await page.getByRole('combobox').first().selectOption('frontend')
    await page.getByRole('button', { name: 'Next' }).click()
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: /Choose a PDF/ }).click()])
    await fc.setFiles(fixture)
    await expect(page.getByText(/Imported sample-resume.txt: found 2 job/)).toBeVisible()
    await page.getByRole('button', { name: 'Next' }).click()
    await page.getByRole('button', { name: 'Finish setup' }).click()
    await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening), Priya/ })).toBeVisible()
  })

  test('data is saved in the browser and survives a reload', async () => {
    await nav('My profile')
    await page.getByRole('tab', { name: /My stories/ }).click()
    await page.getByRole('button', { name: '+ Add a story' }).click()
    await page.getByPlaceholder('e.g. Fixed the late-night outage').fill('Cut the API response time')
    await page.getByText('Action: what did YOU do? (steps)').locator('..').locator('textarea').fill('I added Redis caching and measured the result.')
    await page.getByRole('button', { name: 'Save story' }).click()
    await expect(page.getByText('Cut the API response time')).toBeVisible()
    await page.waitForTimeout(600)
    await page.reload()
    await page.waitForFunction(() => (window as any).crossOriginIsolated === true)
    await nav('My profile')
    await expect(page.locator('input[value="Priya Sharma"]')).toBeVisible()
    await page.getByRole('tab', { name: /My stories/ }).click()
    await expect(page.getByText('Cut the API response time')).toBeVisible()
  })

  test('resume builder: preview, ATS score, print-to-PDF, DOCX download and re-import', async () => {
    await nav('Resume builder')
    await expect(page.frameLocator('iframe.preview').locator('h1')).toHaveText('Priya Sharma')
    await page.getByRole('button', { name: 'Download PDF' }).click()
    await expect.poll(() => page.evaluate(() => (window as any).__printed.length)).toBeGreaterThan(0)
    expect(await page.evaluate(() => (window as any).__printed[0])).toContain('Priya Sharma')
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Word (.docx)' }).click()])
    expect(dl.suggestedFilename()).toBe('Priya Sharma.docx')
    const docxPath = path.join(os.tmpdir(), `ip-${Date.now()}.docx`)
    await dl.saveAs(docxPath)
    expect(fs.readFileSync(docxPath).subarray(0, 2).toString()).toBe('PK')
    // round trip through the browser DOCX reader
    const r = await page.evaluate(async (b64) => {
      const bin = atob(b64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      const file = new File([bytes], 'again.docx')
      const orig = HTMLInputElement.prototype.click
      HTMLInputElement.prototype.click = function (this: HTMLInputElement) {
        if (this.type === 'file') {
          const dt = new DataTransfer()
          dt.items.add(file)
          this.files = dt.files
          setTimeout(() => this.dispatchEvent(new Event('change')))
          return
        }
        return orig.call(this)
      }
      return (window as any).api.importResume()
    }, fs.readFileSync(docxPath).toString('base64'))
    expect(r.ok).toBe(true)
    expect(r.profile.fullName).toBe('Priya Sharma')
    expect(r.profile.experience.length).toBeGreaterThanOrEqual(2)
    expect(JSON.stringify(r.profile.experience)).toContain('Redis caching')
  })

  test('job tracker: add a job, see match and cover letter', async () => {
    await nav('Job tracker')
    await page.getByRole('button', { name: '+ Add a job' }).click()
    await page.getByText('Job title', { exact: true }).locator('..').locator('input').fill('Frontend Engineer')
    await page.getByText('Company', { exact: true }).locator('..').locator('input').fill('Acme')
    await page.locator('textarea').first().fill('Frontend Engineer\nWe need strong React and TypeScript, REST APIs, Jest testing, GraphQL and AWS.')
    await page.getByRole('button', { name: 'Save job' }).click()
    await expect(page.getByRole('dialog', { name: 'Job details' })).toBeVisible()
    await page.getByRole('button', { name: 'Cover letter' }).first().click()
    await expect(page.locator('textarea').first()).toContainText('Acme')
    await page.getByRole('button', { name: 'Close' }).click()
    await expect(page.locator('.kcard', { hasText: 'Frontend Engineer' })).toBeVisible()
  })

  test('mock interview by typing, then progress', async () => {
    await nav('Mock interview')
    await page.getByText('How will you answer?').locator('..').locator('select').selectOption('type')
    await page.getByText('Number of questions').locator('..').locator('select').selectOption('3')
    await page.getByRole('button', { name: 'Start interview' }).click()
    for (let i = 0; i < 3; i++) {
      await expect(page.getByText(`Question ${i + 1} of 3`)).toBeVisible()
      await page.getByLabel('Your answer').fill('First, I would explain the main idea in simple words. For example, in my last project I built a React dashboard and I reduced the API time by caching results. As a result users were happier, and in short I learned to measure first.')
      await page.getByRole('button', { name: 'Score my answer' }).click()
      await expect(page.getByText('How to improve')).toBeVisible()
      await page.getByRole('button', { name: /Next question|Finish session/ }).click()
    }
    await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
    await nav('Progress')
    await expect(page.getByText('3 answers · 1 session')).toBeVisible()
  })

  test('english coach, live notes mode and consent gate', async () => {
    await nav('English coach')
    await page.locator('textarea').first().fill('In my previous organisation I utilized React in order to facilitate the development of numerous dashboards.')
    await expect(page.locator('.bubble').first()).toContainText('used React to help')
    await nav('Live assistant')
    await expect(page.getByText('Use this openly.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Start listening' })).toBeDisabled()
    await page.getByRole('radio', { name: /Notes only/ }).check()
    await page.getByRole('button', { name: 'Open my notes' }).click()
    await expect(page.getByText('My talking points')).toBeVisible()
    await page.getByRole('button', { name: '■ Stop' }).click()
  })

  test('apply & network: apply pack, referral draft, mail links, and no password storage', async () => {
    await nav('Apply & Network')
    await expect(page.getByText('Your passwords stay with the job sites.')).toBeVisible()
    // apply pack for the saved job
    await expect(page.getByRole('heading', { name: 'Tailor your resume for this job' })).toBeVisible()
    await expect(page.getByLabel('Cover letter')).toContainText('Acme')
    await expect(page.getByText('Tell me about yourself')).toBeVisible()
    await page.getByRole('button', { name: 'I submitted it' }).click()
    await expect(page.getByText('Already marked as applied')).toBeVisible()
    // people + draft
    await page.getByRole('tab', { name: /Referrals & people/ }).click()
    await page.getByRole('button', { name: '+ Add a person' }).click()
    await page.getByText('Name', { exact: true }).locator('..').locator('input').fill('Rahul Verma')
    await page.getByText('Company they work at').locator('..').locator('input').fill('Acme')
    await page.getByText('Their email address').locator('..').locator('input').fill('rahul@acme.com')
    await page.getByRole('button', { name: 'Save' }).click()
    await page.getByRole('button', { name: 'Write message' }).click()
    const msg = page.getByLabel('Message text')
    await expect(msg).toContainText('Hi Rahul')
    await expect(msg).toContainText('Priya Sharma')
    await page.evaluate(() => { (window as any).__opened = []; (window as any).api.openExternal = async (u: string) => (window as any).__opened.push(u) })
    await page.getByRole('button', { name: 'Open in my email app' }).click()
    await page.getByRole('button', { name: 'Open in Gmail' }).click()
    const opened: string[] = await page.evaluate(() => (window as any).__opened)
    expect(opened[0]).toMatch(/^mailto:rahul%40acme\.com\?subject=/)
    expect(opened[1]).toContain('mail.google.com')
    await page.getByRole('button', { name: 'I sent it' }).click()
    await expect(page.getByLabel('Status of Rahul Verma')).toHaveValue('sent')
    // saved answers never accept passwords
    await page.getByRole('tab', { name: 'My saved answers' }).click()
    await page.getByRole('button', { name: '+ Notice period' }).click()
    await page.getByLabel('Your answer').fill('30 days')
    await page.getByLabel('Question').first().click()
    await page.getByRole('button', { name: '+ Add another' }).click()
    await page.getByLabel('Question').last().fill('LinkedIn password')
    await page.getByLabel('Your answer').last().click()
    await expect(page.getByText(/Not saved: this looks like a password/)).toBeVisible()
  })

  test('settings lists the models and works without them', async () => {
    await nav('Settings')
    await expect(page.getByText('Balanced (3B)')).toBeVisible()
    await expect(page.getByText('Speech: Base (English)')).toBeVisible()
    const info = await page.evaluate(() => (window as any).api.aiModels())
    expect(info.models.length).toBeGreaterThan(5)
  })

  test.describe('on-device AI in the browser (downloads about 600 MB the first time)', () => {
    test.skip(!withAi || !audio, 'set E2E_WEB_AI=1 and E2E_AUDIO to run')

    test('download the tiny language model and the speech model into the browser cache', async () => {
      test.setTimeout(900000)
      const r1 = await page.evaluate(() => (window as any).api.aiDownload('whisper-base.en'))
      expect(r1.ok, JSON.stringify(r1)).toBe(true)
      const r2 = await page.evaluate(() => (window as any).api.aiDownload('qwen2.5-0.5b'))
      expect(r2.ok, JSON.stringify(r2)).toBe(true)
      const info = await page.evaluate(() => (window as any).api.aiModels())
      expect(info.models.find((m: any) => m.id === 'whisper-base.en').installed).toBe(true)
      expect(info.models.find((m: any) => m.id === 'qwen2.5-0.5b').installed).toBe(true)
      await page.evaluate(() => (window as any).api.saveSettings({ llmModel: 'qwen2.5-0.5b', sttModel: 'whisper-base.en' }))
    })

    test('the language model generates text in the browser', async () => {
      test.setTimeout(300000)
      const r = await page.evaluate(() => (window as any).api.aiGenerate({ system: 'You are a coach.', user: 'In one sentence: why is practice useful for interviews?', maxTokens: 40 }))
      console.log('LLM:', JSON.stringify(r))
      expect(r.ok, JSON.stringify(r)).toBe(true)
      expect(r.text.length).toBeGreaterThan(10)
    })

    test('the live assistant hears the spoken question from the microphone and shows an outline', async () => {
      test.setTimeout(300000)
      await nav('Live assistant')
      await page.getByRole('radio', { name: /Listening assistant/ }).check()
      await page.getByRole('checkbox').nth(0).check()
      await page.getByRole('checkbox').nth(1).check()
      await page.getByRole('button', { name: 'Start listening' }).click()
      await expect(page.getByText('AI assistant active · listening')).toBeVisible()
      await expect(page.locator('.answercard')).toBeVisible({ timeout: 180000 })
      await expect(page.locator('.answercard')).toContainText(/process|thread/i)
      await page.getByRole('button', { name: '■ Stop' }).click()
      await expect(page.getByRole('button', { name: 'Start listening' })).toBeDisabled()
    })
  })
})
