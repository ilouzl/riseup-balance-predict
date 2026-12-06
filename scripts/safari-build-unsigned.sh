#!/usr/bin/env bash
# Compile the Safari wrapper without an Apple Developer account.
# Ad-hoc signing lets the app extension embed without a certificate.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f dist/safari/manifest.json ]]; then
  echo "error: dist/safari/manifest.json is missing. Run: node scripts/build.mjs" >&2
  exit 1
fi

if ! command -v xcodebuild >/dev/null 2>&1; then
  echo "error: xcodebuild is not available. The Safari project can only be built on macOS." >&2
  exit 1
fi

SIGNING=(
  CODE_SIGN_STYLE=Manual
  "CODE_SIGN_IDENTITY=-"
  CODE_SIGNING_ALLOWED=YES
  CODE_SIGNING_REQUIRED=NO
  "DEVELOPMENT_TEAM="
  "PROVISIONING_PROFILE_SPECIFIER="
  AD_HOC_CODE_SIGNING_ALLOWED=YES
)

echo "Xcode: $(xcodebuild -version | tr '\n' ' ')"

xcodebuild \
  -project safari/RiseupCashflow.xcodeproj \
  -scheme RiseupCashflow-macOS \
  -configuration Release \
  -destination 'platform=macOS' \
  -derivedDataPath dist/derived/macos \
  "${SIGNING[@]}" \
  build

xcodebuild \
  -project safari/RiseupCashflow.xcodeproj \
  -scheme RiseupCashflow-iOS \
  -configuration Release \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath dist/derived/ios \
  "${SIGNING[@]}" \
  build

echo "Safari wrapper compiled for macOS and the iOS Simulator."
