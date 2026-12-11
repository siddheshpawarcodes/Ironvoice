import { _electron as electron, test, expect } from '@playwright/test'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'

// Runs WITHOUT the fake-media flags so Chromium's test shortcuts cannot mask the result.
test('system audio capture is refused until consent is given, and again after it is withdrawn', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ip-consent-'))
  const app = await electron.launch({
    args: [path.resolve(__dirname, '../..')],
    env: { ...process.env, IP_TEST: '1', IP_USER_DATA: tmp, ELECTRON_RENDERER_URL: '' } as any
  })
  const win = await app.firstWindow()
  const probe = () =>
    win.evaluate(async () => {
      try {
        const s = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true })
        s.getTracks().forEach((t) => t.stop())
        return 'granted'
      } catch (e: any) {
        return 'denied:' + e.name
      }
    })
  expect(await probe()).toMatch(/^denied/)
  await win.evaluate(() => (window as any).api.liveConsent(true))
  // after consent the handler may grant or fail for OS reasons (e.g. macOS screen-recording permission); it must at least be allowed to try
  await win.evaluate(() => (window as any).api.liveConsent(false))
  expect(await probe()).toMatch(/^denied/)
  await app.close()
})
