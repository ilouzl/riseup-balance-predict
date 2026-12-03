#!/usr/bin/env bash
# Attach the Chrome zip to a GitHub Release named v<manifest version>.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

bash "$(dirname "$0")/check-tag.sh"
VERSION="$(node --input-type=module -e "import { readVersion } from './scripts/version.mjs'; process.stdout.write(readVersion().version)")"
TAG="v${VERSION}"
ZIP="dist/riseup-cashflow-${VERSION}-chrome.zip"
SHA_FILE="dist/riseup-cashflow-${VERSION}-chrome.zip.sha256"

if [[ ! -f "$ZIP" || ! -f "$SHA_FILE" ]]; then
  echo "error: ${ZIP} is missing. Run: node scripts/build.mjs" >&2
  exit 1
fi

NOTES="$(cat <<EOF
Riseup Cashflow ${VERSION}

Chrome package: \`riseup-cashflow-${VERSION}-chrome.zip\`

Store uploads run in this workflow and skip, with a notice, when the repository secrets are not set. Setup steps are in docs/release.md.
EOF
)"

if gh release view "$TAG" >/dev/null 2>&1; then
  gh release upload "$TAG" "$ZIP" "$SHA_FILE" --clobber
else
  gh release create "$TAG" "$ZIP" "$SHA_FILE" \
    --title "$TAG" \
    --notes "$NOTES" \
    --target "${GITHUB_SHA:?GITHUB_SHA is required}"
fi

echo "GitHub Release ${TAG} has the Chrome package."
