import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'extension', 'manifest.json');

// Each component is 0–99 so the Apple CFBundleVersion stays inside a signed
// 32-bit integer and still increases whenever the manifest version increases.
const VERSION_PATTERN = /^(0|[1-9]\d?)(\.(0|[1-9]\d?)){0,3}$/;

export function repoRoot() {
  return root;
}

export function readManifest() {
  return JSON.parse(readFileSync(manifestPath, 'utf8'));
}

export function appleBuildNumber(version) {
  if (!VERSION_PATTERN.test(version)) {
    throw new Error(
      `Unsupported extension version "${version}". Use one to four numeric components, each 0–99, with no leading zeros. The version in extension/manifest.json is the source of truth.`
    );
  }
  const parts = version.split('.').map(Number);
  while (parts.length < 4) parts.push(0);
  return parts[0] * 1_000_000 + parts[1] * 10_000 + parts[2] * 100 + parts[3];
}

export function readVersion() {
  const manifest = readManifest();
  const version = manifest.version;
  return {
    version,
    tag: `v${version}`,
    appleBuildNumber: appleBuildNumber(version),
    manifest
  };
}
