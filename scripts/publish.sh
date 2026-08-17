#!/usr/bin/env bash
# Publish dsh-chat-tree to GitHub.
#
# Prerequisites: gh CLI installed and authenticated (gh auth login), or a
# remote already configured. Run from the repository root.
set -euo pipefail

cd "$(dirname "$0")/.."

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "Working tree is not clean — commit or stash first."
  exit 1
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "gh CLI is not authenticated. Run: gh auth login"
  exit 1
fi

REPO_NAME="$(basename "$PWD")"
if git remote get-url origin >/dev/null 2>&1; then
  echo "origin already configured: $(git remote get-url origin)"
  git push -u origin main
else
  echo "Creating GitHub repository: $REPO_NAME"
  gh repo create "$REPO_NAME" --public --source . --push
fi

echo "Done. Optionally publish to npm later with: npm publish"
