# Work log

Newest entries at the bottom. Each entry: what changed, how it was verified, what was **not** verified, next steps. The raw chat transcript is deliberately not committed (it contains personal details); this file is the curated record.

## 2026-12-11: initial build (single long session, Claude Code)

### Origin and scope decisions
- A friend of the owner freezes in real interviews (fine in mocks), worries about English fluency and tech knowledge. First ask: an app that shows answers "undetected" by interviewer security. **Declined** the stealth part (D1 in `DECISIONS.md`) and offered a consent-based design, which the owner then specified as "Interview coach" with profile, mock interviews, a permission-based live assistant, communication coach and analytics.
- Constraints: free, local, small AI; friend has an 8 GB RAM Windows laptop (Intel 12th-gen i5). Built autonomously on an Intel Mac.
- Electron chosen over Flutter (D3).

### Built
- Shared logic (`src/shared`): scoring, question bank (about 400 questions, 25 domains, written by three parallel agents and validated for unique ids and coverage), resume parser and builder (3 ATS templates), job tracker helpers, answer planner and grounding checks, coach tools, engine (adaptive difficulty, spaced repetition, analytics).
- Desktop shell: Electron 45 + electron-vite, JSON store, AI manager, local AI worker (llama.cpp + Whisper), consent-gated system-audio capture.
- UI pages: Home, Profile (7 tabs, STAR stories), Resume builder, Job tracker (kanban), Practice (voice or typed), English coach, Live assistant, Progress, Settings with model manager, Onboarding.
- Themes: light (cream/plum) and dark (near-black/plum/mauve) from user-supplied palettes.
- Website build for GitHub Pages: `src/web` implements `window.api` in the browser (localStorage, file pickers, DOCX download, print-to-PDF, wllama LLM, Whisper worker), `coi-serviceworker` for cross-origin isolation.
- **Apply & Network** page: apply pack per job (resume tailoring link, cover letter, common answers, open job page, mark applied), referral/follow-up/thank-you drafts with mail links, reminders, saved answers with password guard. Added after the owner asked for credential-based auto-apply and auto-emailing, which was declined in that form (D5).
- Packaging and CI: `electron-builder.yml`, `.github/workflows/pages.yml`, `.github/workflows/windows.yml`.
- Docs: README, `docs/USER_GUIDE.md`, `docs/PUBLISH.md`, this file, `CLAUDE.md`, `AGENTS.md`.

### Verified (all run on macOS Intel, Node 26, npm 11)
- `npm run typecheck` clean.
- `npm test`: 53 unit tests pass (scoring, parsing, PDF text, resume build, retrieval, bank sanity, outreach).
- Worker self-test with real models: Qwen2.5 0.5B loads, streams (about 8 tokens/s on 8 CPU threads), JSON-schema output, cancel; Whisper base transcribes a 4.1 s spoken question correctly in about 6 s (model load about 12 s) and returns nothing for silence.
- Desktop e2e (Playwright + Electron, hidden window): onboarding with resume import, profile edit persistence, resume builder with PDF and DOCX export, PDF re-import round trip, job tracker, typed mock interview, coach, live notes mode, Apply & Network, settings, real Whisper + LLM through IPC; separate consent test proves system-audio capture is denied before consent and after withdrawal.
- Website e2e (Playwright, headless Chromium): the same flows plus DOCX download and re-import, browser storage persistence across reload, and with real models: downloads Whisper base and Qwen2.5 0.5B into the browser cache, generates text, and the live assistant hears a spoken question from the (fake) microphone and shows an answer outline.
- Measured: browser LLM about 0.9 tokens/s (Qwen2.5 0.5B, headless Chromium, Intel Mac), far slower than native.

### Not verified (do these before relying on them)
- **Windows**: the NSIS installer build (`npm run dist:win`) has never been run; packaged app, `asar: false` layout, native module loading, and Windows system-audio loopback are untested. Need a smoke test on a real Windows laptop.
- A real 8 GB RAM machine (memory use of 3B model + Whisper under load).
- Safari and Firefox for the website; mobile layouts.
- GitHub Pages deployment (workflow written, never run).
- Accessibility audit beyond contrast checks and labelled controls.
- Real microphone and real interviewer-style audio (only synthetic speech and fake devices were used).

### Known limitations
- Behavioural answer scoring is lexical (keywords plus structure); semantic matching with a small embedding model is a planned improvement.
- Scanned PDFs cannot be imported (no OCR).
- Website AI is slow; WebGPU path (wllama supports it) not tuned.
- Model downloads come from Hugging Face; no mirror or integrity pinning yet.

### Next steps (suggested order)
1. Run the Windows workflow, install on a Windows laptop, smoke test: import resume, download models, mock interview by voice, live assistant with system audio.
2. Publish the website to GitHub Pages and test it on the owner's devices.
3. (Done) Product name settled: Ironvoice, see D9.
4. Semantic key-point matching; pin model checksums; code-sign the installer; auto-update.
5. Optional: Hindi/regional language UI strings.

## 2026-12-11: rename to Ironvoice

- App renamed from "Nailed It" to **Ironvoice** (owner's choice; target repo `siddheshpawarcodes/Ironvoice`). Touched: `package.json`, `package-lock.json`, `electron-builder.yml` (`appId` now `app.ironvoice.desktop`, installer `Ironvoice-Setup-x.y.z.exe`), app and web titles, logo mark (now "IV"), favicon, docs, tests, windows workflow artifact name. Web title no longer says "interview coach".
- `vite.web.config.mts` uses `base: './'`, so the site works under `/Ironvoice/` without changes.
- Verification: see the command results recorded in the next entry if any; at the time of writing the checks below were re-run after the rename.
- Not done: nothing has been pushed to GitHub; Pages deploy is still unverified.
