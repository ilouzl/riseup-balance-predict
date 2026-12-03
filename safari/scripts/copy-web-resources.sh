#!/usr/bin/env bash
# Copy the freshly built extension into the Safari appex.
# The Xcode project does not keep its own copy of the JavaScript.
set -euo pipefail

ROOT="$(cd "${PROJECT_DIR}/.." && pwd)"
SRC="${ROOT}/dist/safari"
# macOS keeps web resources in Contents/Resources. iOS keeps them in the appex
# root. UNLOCALIZED_RESOURCES_FOLDER_PATH is that directory on both. Files
# placed beside Contents make codesign fail with "unsealed contents present
# in the bundle root".
if [[ -z "${TARGET_BUILD_DIR:-}" || -z "${UNLOCALIZED_RESOURCES_FOLDER_PATH:-}" ]]; then
  echo "error: Xcode did not set the extension resource path." >&2
  exit 1
fi
DEST="${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}"

if [[ ! -f "${SRC}/manifest.json" ]]; then
  echo "error: ${SRC}/manifest.json is missing. From the repository root run: node scripts/build.mjs" >&2
  exit 1
fi

mkdir -p "${DEST}"
rsync -a --exclude 'Info.plist' "${SRC}/" "${DEST}/"
