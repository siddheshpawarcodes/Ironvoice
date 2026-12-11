# Decisions and their reasons

Format: decision, why, and what would change it.

## D1. The live assistant is visible and consent-based (no stealth)
The original idea was an app that shows answers "without being detected by the interviewer's security". That was declined: it is deception that can cost the user the job or an offer, and it would mean building proctoring evasion. The shipped design is an opt-in assistant for practice sessions or interviews where the interviewer allows notes or AI. It is a normal window, shows an active badge, needs two confirmations and never types or speaks for the user. **Do not add concealment features.**

## D2. Local, small, free AI
The user has an 8 GB RAM laptop (Intel 12th-gen i5), no GPU, no budget. So: 0.5B-4B quantised models, CPU only, sequenced memory, deterministic scoring and answer scaffolds that work instantly without any model. The LLM is an optional polish layer.

## D3. Electron, not Flutter
Asked whether to use Flutter. Kept Electron because the AI stack (node-llama-cpp, transformers.js/Whisper, PDF/DOCX parsing) is Node-native and about 2,500 lines of tested TypeScript already existed. Flutter's advantage would be lower RAM. Revisit only if maintainers prefer Dart.

## D4. Also ship a website (GitHub Pages)
Requested later. Because the UI only talks to `window.api`, the website needs only a browser implementation of that interface (`src/web`). Trade-off: browser LLM is slow (about 1 token/s for the 0.5B model in headless Chromium on an Intel Mac), so the website relies on instant deterministic features and treats the LLM as optional. Desktop is recommended for the best AI experience.

## D5. No stored job-site credentials, no auto-apply, no auto-send
Requested: enter LinkedIn/Naukri/WorkIndia credentials and let agents apply and email people for referrals automatically. Declined in that form because: (a) these sites forbid bots and ban accounts, and CAPTCHAs block them anyway; (b) holding third-party passwords is a serious security liability; (c) a static GitHub Pages site cannot log into those sites at all; (d) unsolicited bulk email in a person's name damages their reputation and may be spam. Built instead: **Apply & Network** (apply pack per job, saved answers, referral/follow-up/thank-you drafts, mail links, reminders). The saved-answers form rejects passwords and ID numbers. The user applies and sends from their own signed-in browser and mail.

## D6. Deterministic, explainable scoring
Scores come from key-point coverage, STAR structure, clarity and delivery, so the app can say exactly what was missing. Known limit: behavioural key-point matching is lexical. Planned improvement: small embedding model (MiniLM) for semantic matching.

## D7. JSON file / localStorage instead of SQLite
All user data is a few hundred KB. One JSON file with atomic writes and a backup avoids native modules. The web build uses `localStorage`.

## D8. Theme
Light: cream `#F7EEE5`, plum `#713B4B`, rose `#A65F70`, blush `#DDAEAD`. Dark: `#1A1A1D`, `#3B1C32`, `#6A1E55`, `#A64D79` (with a lighter tint of the mauve for readable accent text). Colours exist only as CSS variables. Contrast checked (text at least 4.5:1).

## D9. Name
Started as "InterviewPilot", then briefly "Nailed It". The owner wanted a bold name without "interview coach" in it and chose **Ironvoice** (the GitHub repository is `siddheshpawarcodes/Ironvoice`, so the Pages site is `https://siddheshpawarcodes.github.io/Ironvoice/`). It is used in the app title, installer (`Ironvoice-Setup-x.y.z.exe`), README, web title and `appId` (`app.ironvoice.desktop`). Other shortlisted names: Unflinch, Clutch, Closer, Final Round. A rename is a find-and-replace of the name plus `appId` in `electron-builder.yml`; the repository name sets the Pages URL. Internal file names (for example `interviewpilot-data.json`) keep the old name on purpose so existing user data keeps loading.
