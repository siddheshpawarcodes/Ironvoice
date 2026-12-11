# Publishing to GitHub (and the website on GitHub Pages)

You need a free GitHub account. Everything below is done on **your** computer, signed in as **you**.

## Option A: with the GitHub command line (fastest)

1. Install Git: https://git-scm.com/downloads
2. Install the GitHub CLI: https://cli.github.com (on a Mac: `brew install gh`; on Windows: `winget install GitHub.cli`)
3. Sign in (a browser window opens, approve it):
   ```bash
   gh auth login
   ```
4. In the project folder, run the helper script (it asks nothing secret; it only needs the repository name you choose):
   ```bash
   bash scripts/publish-to-github.sh my-repo-name
   ```
   It creates a **public** repository (GitHub Pages is free for public repositories), commits the project and pushes it.
5. On GitHub open the repository → **Settings → Pages** → under **Build and deployment** set **Source: GitHub Actions**.
6. Open the **Actions** tab and wait for **Deploy website to GitHub Pages** to turn green (2 to 5 minutes).
7. Your website is at `https://<your-username>.github.io/my-repo-name/` (for this project: `https://siddheshpawarcodes.github.io/Ironvoice/`).

## Option B: with GitHub Desktop (no command line)

1. Install GitHub Desktop: https://desktop.github.com and sign in.
2. **File → Add local repository** and choose the project folder. If it says it is not a repository, click **create a repository**.
3. Commit all files (write a message like "First version"), then click **Publish repository**. Keep **Keep this code private** unticked (Pages needs a public repository on the free plan).
4. Continue from step 5 of Option A.

## Get the Windows installer

The installer is built by GitHub, so you do not need a Windows computer:

1. In the repository open **Actions → Build Windows installer → Run workflow**, or push a version tag:
   ```bash
   git tag v1.0.0 && git push origin v1.0.0
   ```
2. When it finishes, download `Ironvoice-Setup-<version>.exe` from the run's **Artifacts** (or from **Releases** if you used a tag).
3. Windows may show "Windows protected your PC" because the installer is not code-signed: click **More info → Run anyway**.

## Updating later

Change files, then commit and push to `main`. The website redeploys automatically.

## Checklist before making it public

- No personal data in the repository (resumes, backups, `.env` files). `.gitignore` already excludes models, build output and `node_modules`.
- Decide the final name (see `docs/DECISIONS.md` D9) before sharing the link, because the repository name is part of the website address.
