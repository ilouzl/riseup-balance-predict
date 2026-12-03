#!/usr/bin/env bash
# Copy the freshly built extension into the Safari appex.
# The Xcode project does not keep its own copy of the JavaScript.
set -euo pipefail

ROOT="$(cd "${PROJECT_DIR}/.." && pwd)"
SRC="${ROOT}/dist/safari"
DEST="${TARGET_BUILD_DIR}/${WRAPPER_NAME}"

if [[ ! -f "${SRC}/manifest.json" ]]; then
  echo "error: ${SRC}/manifest.json is missing. From the repository root run: node scripts/build.mjs" >&2
  exit 1
fi

mkdir -p "${DEST}"
rsync -a --exclude 'Info.plist' "${SRC}/" "${DEST}/"
