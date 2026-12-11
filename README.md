# Ironvoice

A private, free preparation app for job seekers. It helps you **prepare** (profile, resume builder), **apply** (job tracker, apply packs, cover letters), **network** (referral and follow-up message drafts), **practise** (mock interviews in any field, English coach, progress tracking) and, if you choose, use a **consent-based live assistant**.

Everything runs on your own device. Your resume and answers are never uploaded. The AI is a small open model that runs locally.

> **New here?** Read the step-by-step [User guide](docs/USER_GUIDE.md). **Publishing it yourself?** See [Publish to GitHub](docs/PUBLISH.md). **AI agent or contributor?** Start with [CLAUDE.md](CLAUDE.md) and [docs/WORKLOG.md](docs/WORKLOG.md).

It comes in two forms that share the same code:

| | Desktop app (Windows) | Website (GitHub Pages) |
|---|---|---|
| Install | Installer (`Ironvoice-Setup-x.y.z.exe`) | Nothing, open the link |
| AI | llama.cpp + Whisper on your CPU (faster) | The same models in your browser via WebAssembly (slower, no install) |
| Your data | A file in your user folder | This browser's storage |
| PDF export | Direct | Browser print dialog, choose "Save as PDF" |

## What you get

- **Profile**: import a PDF/DOCX/TXT resume, edit everything, keep STAR stories. Nothing is invented: answers only use what you wrote.
- **Resume builder**: three ATS-safe templates, tailoring to a job description, an ATS check, bullet rewriting, export to PDF/DOCX/TXT.
- **Job tracker**: kanban board, match score against a job description, cover letter and follow-up email drafts, search links.
- **Apply & Network**: a ready-to-use pack for each application (tailored resume, cover letter, answers to common questions), referral / follow-up / thank-you message drafts that open in your own email or LinkedIn, reminders, and saved answers. **You** log in, press Submit and press Send. It never asks for your job-site passwords and never sends anything for you (see [docs/DECISIONS.md](docs/DECISIONS.md), D5).
- **Mock interviews**: about 400 questions across 25 fields (software, data, finance, healthcare, trades, sales, education, ...), typed or spoken answers, explainable scoring, follow-up questions, adaptive difficulty and spaced repetition.
- **English coach**: simplify sentences, a phrase bank, what to say when you do not know, speaking drills.
- **Progress**: readiness score, weak topics, streak.
- **Live assistant (opt-in)**: listens with your permission and shows a short outline built from your own profile. See "Responsible use" below.

## Responsible use (please read)

The live assistant is designed to be **used openly**:

- Use it in **practice sessions**, or when **the interviewer knows and allows** notes or an AI assistant. Many employers and tests forbid AI help. Ask first.
- It is a normal, visible window or page. It does **not** hide from screen sharing, the taskbar or proctoring tools, and it must not be modified to do so.
- Audio capture needs two explicit confirmations every time, shows an "AI assistant active" badge while running, and stops when you press Stop. Nothing is recorded or sent anywhere.
- It never types or speaks for you. Suggestions come only from your own profile and a question bank; unverified numbers are flagged.

## Run the website locally

```bash
npm ci
npm run dev:web      # http://127.0.0.1:5174
npm run build:web    # static site in dist-web/
```

### Publish on GitHub Pages

1. Create a GitHub repository and push this project to the `main` branch.
2. In the repository go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The workflow in `.github/workflows/pages.yml` type-checks, tests, builds and deploys on every push. Your site appears at `https://<user>.github.io/<repo>/` (this project: `https://siddheshpawarcodes.github.io/Ironvoice/`).

Full walkthrough with and without the command line: [docs/PUBLISH.md](docs/PUBLISH.md).

Notes about the website:

- GitHub Pages cannot set the special headers WebAssembly threads need, so the site registers a tiny service worker (`coi-serviceworker`) and reloads once on the first visit. That makes the AI noticeably faster.
- The AI models are downloaded **from Hugging Face directly to the visitor's browser** and cached there. The site's own files are only the app and the WebAssembly runtimes (about 50 MB).
- Browsers can clear site storage. Use **Settings → Back up my data** from time to time.
- Use a current Chrome, Edge or Firefox. 8 GB of RAM works with the 1.5B model; the 3B model is better but slower in a browser.

## Run the desktop app

```bash
npm ci
npm run dev          # development
npm run build && npm run preview   # production build, run locally
npm run dist:win     # Windows installer into release/ (run on Windows, or use the workflow below)
```

To build the Windows installer without a Windows computer: push a tag such as `v1.0.0` (or run the **Build Windows installer** workflow by hand). The installer is attached to the run and to the release.

First start: open **Settings → AI models** and download one language model and one speech model (about 2 GB for the recommended pair). After that the app works offline.

Models: Qwen2.5 (0.5B/1.5B/3B), Llama 3.2 3B and Qwen3 4B in 4-bit GGUF; Whisper tiny/base/small (English). The default for an 8 GB laptop is Qwen2.5 3B plus Whisper base.

If speech to text fails on Windows, install the free "Microsoft Visual C++ Redistributable (x64)" and restart the app.

## Tests

```bash
npm run typecheck
npm test                                   # unit tests (scoring, parsing, resume, question bank, ...)
npm run build && npx playwright test       # desktop end-to-end (hidden window)
npm run build:web && npx playwright test -c playwright.web.config.ts   # website end-to-end (headless)
```

Real-model tests need the models: set `E2E_MODELS_DIR`, `E2E_AUDIO` (a WAV of a spoken question) and, for the website, `E2E_WEB_AI=1`.

## Project layout

- `src/shared`: all the logic (scoring, resume parsing and building, question bank, planning). Pure TypeScript with unit tests.
- `src/renderer`: the React user interface, shared by both versions through one interface, `window.api` (`src/shared/api.ts`).
- `src/main`, `src/preload`, `src/worker`: the desktop shell and the local AI worker.
- `src/web`: the browser implementation of `window.api` (storage, file handling, WebAssembly AI).
- `docs/`: user guide, publishing guide, architecture, decisions and the work log.

## Honest limitations

- Answer scoring for behavioural questions is keyword and structure based; it is a coach, not an examiner. The AI wording is only as good as a small local model.
- A scanned (image-only) PDF resume cannot be read; use DOCX/TXT or paste text.
- The desktop app was tested on macOS (Intel) here; the Windows installer is built by CI and has not been run on a real 8 GB Windows laptop yet. Windows audio capture and the packaged installer should be smoke-tested once.
