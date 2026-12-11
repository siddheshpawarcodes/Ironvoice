#!/usr/bin/env bash
# Creates a public GitHub repository from this folder and pushes it. Run from the project root:
#   bash scripts/publish-to-github.sh my-repo-name
# Needs: git, GitHub CLI (gh), and `gh auth login` done once.
set -euo pipefail

NAME="${1:-}"
if [ -z "$NAME" ]; then echo "Usage: bash scripts/publish-to-github.sh <repository-name>"; exit 1; fi
command -v git >/dev/null || { echo "Git is not installed: https://git-scm.com/downloads"; exit 1; }
command -v gh  >/dev/null || { echo "GitHub CLI is not installed: https://cli.github.com"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Not signed in. Run: gh auth login"; exit 1; }

if [ ! -d .git ]; then git init -b main; fi
if ! git config user.name >/dev/null; then
  echo "Git needs your name and email for commits. Set them once, for example:"
  echo '  git config --global user.name "Your Name"'
  echo '  git config --global user.email "you@example.com"   # or your GitHub no-reply address'
  exit 1
fi

git add -A
git commit -m "First version" || echo "(nothing new to commit)"
gh repo create "$NAME" --public --source=. --remote=origin --push

USER_NAME="$(gh api user --jq .login)"
echo
echo "Pushed. Now enable the website:"
echo "  1. Open https://github.com/$USER_NAME/$NAME/settings/pages"
echo "  2. Under 'Build and deployment', set Source to 'GitHub Actions'"
echo "  3. Wait for the 'Deploy website to GitHub Pages' run in the Actions tab"
echo "  4. Your site: https://$USER_NAME.github.io/$NAME/"
