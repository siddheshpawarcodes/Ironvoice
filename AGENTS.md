# AGENTS.md

Instructions for AI coding agents working in this repository (Codex, Cursor, Copilot, Gemini, Claude and others).

**Read `CLAUDE.md` first.** It is the single source of truth for: what the project is, the non-negotiable rules (visible and consent-based live assistant, no stealth, no credential storage, humans send all messages), commands, architecture, conventions and gotchas.

Then read:

1. `docs/WORKLOG.md`: chronological log of what was built, what was verified (and how), what is not verified, and the next steps.
2. `docs/DECISIONS.md`: why key choices were made, including features that were deliberately declined.
3. `docs/ARCHITECTURE.md`: modules, data flow and the `window.api` contract.

Quick start:

```bash
npm ci && npm run typecheck && npm test
npm run build && npx playwright test                              # desktop e2e (hidden window)
npm run build:web && npx playwright test -c playwright.web.config.ts   # website e2e (headless)
```

When you finish a task, append an entry to `docs/WORKLOG.md` and keep the docs in sync with the code.
