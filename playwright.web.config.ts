import { defineConfig } from '@playwright/test'

// Tests for the website build, in headless Chromium (no window is ever shown). Run `npm run build:web` first.
export default defineConfig({
  testDir: 'tests/web',
  timeout: 90000,
  expect: { timeout: 30000 },
  workers: 1,
  reporter: [['list']],
  webServer: { command: 'npm run preview:web', url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 60000 }
})
