# Architecture

## Two builds, one UI

```
                     ┌──────────────────────── src/renderer (React + zustand) ───────────────────────┐
                     │ pages: Home Profile Resume Jobs Network Practice Coach Live Progress Settings │
                     └───────────────────────────────────┬───────────────────────────────────────────┘
                                                         │ window.api  (contract: src/shared/api.ts)
              ┌──────────────────────────────────────────┴───────────────────────────────┐
   Desktop (Electron)                                                           Website (static)
   preload → ipcMain handlers (src/main/index.ts)                               src/web/webApi.ts
   JSON store (src/main/store.ts)                                               localStorage
   files.ts (pdfjs, mammoth, docx, printToPDF)                                  files.ts (pdfjs, mammoth, docx, print dialog)
   ai.ts → utilityProcess → src/worker/ai-worker.mjs                            llm.ts (wllama, WebAssembly) + stt.worker.ts (Whisper, transformers.js)
     node-llama-cpp (GGUF, CPU)  + transformers.js Whisper (onnxruntime-node)    models cached in the browser (OPFS / Cache API)
```

All business logic lives in `src/shared` and is shared by both builds.

## `window.api` contract

Defined in `src/shared/api.ts`. Groups: data (get/save profile, settings, jobs, sessions), import/export (resume import, PDF/DOCX/TXT export, backup/restore), AI (models, download, ensure, generate with streaming chunks, transcribe, cancel, unload), live consent and window-on-top, and event subscriptions (progress, status, chunk). Adding a method means implementing it in `src/preload/index.ts`, `src/main/index.ts` and `src/web/webApi.ts`.

## Data model (`src/shared/types.ts`)

`AppData { profile, jobs, sessions, settings, srs }`. `Profile` also carries optional `contacts` (people to ask for referrals) and `savedAnswers` (reusable application answers). Saved with `normalizeData` (`src/shared/defaults.ts`) so old files keep loading.

## Key modules (`src/shared`)

| Module | Purpose |
|---|---|
| `scoring.ts` | Explainable answer scoring: key-point coverage (stem-tolerant plus fuzzy windows), STAR structure, clarity, delivery. The LLM only adds narrative feedback. |
| `bank.ts`, `data/bank-*.ts` | About 400 questions across 25 domains with key points and model answers. |
| `engine.ts` | Picking questions, adaptive difficulty, spaced repetition, analytics. |
| `resumeParse.ts`, `pdfText.ts` | Resume text to a structured profile; PDF text fragments to lines (column detection, hanging-indent bullets). |
| `resumeBuild.ts` | Three ATS-safe HTML templates, tailoring (re-order only), ATS report, plain-text render. |
| `docxBuild.ts` | Word export shared by both builds. |
| `jobs.ts` | Job columns, search links, match score, cover letter and follow-up templates, next actions. |
| `outreach.ts` | Referral / follow-up / thank-you drafts, mail links, reminders, application answers, sensitive-value guard. |
| `answerPlan.ts`, `retrieve.ts`, `prompts.ts` | Live assistant: instant answer-card scaffold from profile retrieval, optional LLM polish, grounding checks. |
| `models.ts` | Model catalog (GGUF and Whisper), recommendations by RAM. |

## AI runtime notes

- Desktop worker runs as an Electron `utilityProcess` (killable to free RAM, idle unload). It also runs under plain `node` for `scripts/worker-selftest.mjs`.
- Models (desktop): Qwen2.5 0.5B/1.5B/3B, Llama 3.2 3B, Qwen3 4B (Q4_K_M GGUF); Whisper tiny/base/small English. Default for 8 GB: Qwen2.5 3B plus Whisper base. RAM is sequenced: STT and LLM are not both resident when memory is tight.
- Website: same GGUF files through wllama (llama.cpp WebAssembly), Whisper through transformers.js (onnxruntime-web, self-hosted wasm in `src/web/public/ort`).

## Packaging and CI

- `electron-builder.yml`: `asar: false`, excludes GPU llama.cpp builds and other platforms' ONNX binaries.
- `.github/workflows/pages.yml`: typecheck, unit tests, `build:web`, deploy to GitHub Pages.
- `.github/workflows/windows.yml`: builds the NSIS installer on `windows-latest` (manual or on `v*` tags).
