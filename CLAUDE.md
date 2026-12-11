# CLAUDE.md: start here

This file is for AI coding agents (Claude Code and others) and for new human contributors. Read it first, then `docs/WORKLOG.md` (what has been done and what is verified) and `docs/DECISIONS.md` (why things are the way they are). `AGENTS.md` points to the same material for other tools.

## What this project is

**Ironvoice** is a private, free interview-preparation app for job seekers, in two builds that share one codebase:

- **Desktop app** (Electron, Windows target) with a local AI worker (llama.cpp via `node-llama-cpp`, Whisper via `transformers.js`).
- **Website** (static, GitHub Pages) running the same React UI with a browser implementation of the shell (`src/web`), AI via WebAssembly (`@wllama/wllama`, `transformers.js`).

Features: profile and resume import, resume builder (ATS-safe), job tracker, **Apply & Network** (apply packs, referral/outreach drafts, saved answers), mock interviews (about 400 questions, 25 fields), English coach, progress analytics, and an opt-in, visible, consent-based live assistant.

The target user is a job seeker with a modest laptop (8 GB RAM, no GPU) who freezes in real interviews. All AI is small, local and free.

## Non-negotiable rules (do not change these without the owner's explicit say-so)

1. **No stealth.** The live assistant is a normal visible window or page. Never add `setContentProtection`, taskbar hiding, process disguise, anti-screenshare tricks or anything that evades proctoring or monitoring.
2. **Consent first.** Audio capture needs two explicit confirmations each time, shows an "AI assistant active" badge, and stops on Stop. Desktop: the main process refuses `getDisplayMedia` unless `live:consent` was granted (`callback(null)` denies). Tested by `tests/e2e/consent.spec.ts`.
3. **No credentials.** The app never asks for, stores or uses passwords for job sites (LinkedIn, Naukri, ...). No auto-login, auto-apply or scraping. The saved-answers tab refuses passwords/OTP/card/ID values (`isSensitive` in `src/shared/outreach.ts`).
4. **Humans send.** Referral and follow-up messages are only drafted. The user sends them from their own email/LinkedIn (`mailto:` / Gmail / Outlook links). No bulk sending.
5. **Grounded answers.** Generated text may only use facts from the user's profile. `unsupportedNumbers()` flags invented metrics. Resume tailoring re-orders, it never invents.
6. **Local and private.** No analytics, no server, no uploads. Data stays in a JSON file (desktop) or `localStorage` (web). Model files come straight from Hugging Face.

## Commands

```bash
npm ci                       # install (npm 11 blocks install scripts; allowScripts in package.json lists the approved ones)
npm run typecheck            # tsc --noEmit
npm test                     # vitest unit tests (tests/*.test.ts)
npm run dev                  # desktop app with hot reload
npm run build                # electron-vite build -> out/
npm run build:web            # website -> dist-web/ (runs scripts/prepare-web.mjs first)
npm run dev:web              # website dev server on 127.0.0.1:5174
npm run dist:win             # Windows installer (run on Windows or via .github/workflows/windows.yml)
npx playwright test                                   # desktop e2e (needs `npm run build`; window stays hidden)
npx playwright test -c playwright.web.config.ts       # website e2e (needs `npm run build:web`; headless)
node scripts/worker-selftest.mjs --dir <models> --llm qwen2.5-0.5b --stt whisper-base.en --wav <q.wav> --expect thread
```

Env vars for real-model tests: `E2E_MODELS_DIR`, `E2E_AUDIO` (WAV of a spoken question), `E2E_WEB_AI=1`, `E2E_WEB_PROFILE` (persistent browser profile that caches the models). Test hooks in the desktop main process: `IP_TEST`, `IP_USER_DATA`, `IP_MODELS_DIR`, `IP_TEST_RESUME`, `IP_TEST_SAVE_DIR`.

Always run tests so they do not steal focus: Playwright runs hidden/headless; do not add `show()` calls under `IP_TEST`.

## Architecture in one minute

```
src/shared     pure TypeScript logic, unit tested (scoring, parsing, resume build, question bank, outreach, ...)
src/renderer   React UI (zustand store). Talks to the shell only through window.api (src/shared/api.ts)
src/main       Electron main: window, IPC, JSON store, file import/export, AI manager
src/preload    contextBridge exposing window.api
src/worker     ai-worker.mjs: plain Node ESM in an Electron utilityProcess (llama.cpp + Whisper), killable to free RAM
src/web        browser implementation of window.api: localStorage store, file pickers, wllama + Whisper worker
```

Change a feature once in `src/shared` or `src/renderer`; both builds get it. If you add a method to `Api`, implement it in `src/preload`, `src/main/index.ts` **and** `src/web/webApi.ts`.

More detail: `docs/ARCHITECTURE.md`.

## Conventions

- TypeScript strict. Prefer small pure functions in `src/shared` with unit tests in `tests/`.
- UI colours come only from CSS variables in `src/renderer/src/styles.css` (light: cream/plum, dark: near-black/plum/mauve). No hard-coded colours in components.
- Keep UI copy plain and kind; users are often anxious and not native English speakers.
- Do not commit: `node_modules`, `out`, `dist-web`, `release`, model files, `src/web/public/{ort,wllama,coi-serviceworker.js}` (generated by `scripts/prepare-web.mjs`).

## Gotchas learned the hard way

- `onnxruntime-node` is pinned to 1.23.2 via `overrides`: 1.30 ships no `darwin/x64` binary.
- Whisper must receive 16 kHz mono Float32. Silence yields junk like "you"; `cleanWhisper` drops it.
- In a hidden Electron window Chromium's fake microphone delivers silence, so desktop e2e sends WAV samples straight to `aiTranscribe`; the microphone-driven flow is tested in the website e2e (headless Chromium).
- Chromium's `--use-fake-ui-for-media-stream` bypasses the display-media handler, so the consent test runs without fake-media flags.
- Resume PDFs: avoid `letter-spacing` (splits words in text extraction); bullets are drawn as shapes, so `pdfText.ts` recovers them from the hanging indent.
- GitHub Pages cannot set COOP/COEP headers; `coi-serviceworker` provides cross-origin isolation (needed for multi-threaded WebAssembly).
- Browser LLM is slow (about 1 token/s for the 0.5B model in headless Chromium on an Intel Mac). The website leans on instant deterministic features; the desktop app is the recommended AI experience.

## Definition of done for a change

`npm run typecheck && npm test` pass; relevant e2e pass; `docs/WORKLOG.md` has a dated entry (what changed, what was verified, what was not); any new decision is in `docs/DECISIONS.md`.
