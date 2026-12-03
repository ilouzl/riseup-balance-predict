#!/usr/bin/env bash
# Fail when a v* tag does not match extension/manifest.json.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

VERSION="$(node --input-type=module -e "import { readVersion } from './scripts/version.mjs'; process.stdout.write(readVersion().version)")"
TAG="v${VERSION}"

if [[ "${GITHUB_REF_TYPE:-}" == "tag" && "${GITHUB_REF_NAME:-}" != "$TAG" ]]; then
  echo "::error::Tag ${GITHUB_REF_NAME} does not match extension/manifest.json (${TAG}). Bump the manifest or push the matching tag."
  exit 1
fi

if [[ -n "${GITHUB_SHA:-}" ]]; then
  git fetch origin "refs/tags/${TAG}:refs/tags/${TAG}" --quiet || true
  if git rev-parse --verify --quiet "refs/tags/${TAG}^{}" >/dev/null; then
    TAG_SHA="$(git rev-parse "refs/tags/${TAG}^{}")"
    if [[ "$TAG_SHA" != "$GITHUB_SHA" ]]; then
      echo "::error::Tag ${TAG} already points at ${TAG_SHA}, not this commit ${GITHUB_SHA}. Bump the version in extension/manifest.json before releasing again."
      exit 1
    fi
  fi
fi

echo "Release version ${TAG}"
