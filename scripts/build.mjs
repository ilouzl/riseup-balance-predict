import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { appleBuildNumber, readManifest, repoRoot } from './version.mjs';

// Files that ship in the store package. Anything else under extension/ or the
// repo root (graph.py, graph.js, test.html, the unused date adapter) stays out.
export const PACKAGE_FILES = [
  'manifest.json',
  'background.js',
  'content.js',
  'ext-api.js',
  'forecast.html',
  'forecast.js',
  'chart.umd.min.js',
  'THIRD_PARTY_NOTICES.txt',
  'icons/icon-16.png',
  'icons/icon-32.png',
  'icons/icon-48.png',
  'icons/icon-128.png',
  'icons/icon-256.png',
  'icons/icon-512.png'
];

const SAFARI_MIN_VERSION = '16.4';

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

export function zipFiles(files) {
  const time = 0;
  const date = 0x0021;
  const parts = [];
  const centrals = [];
  let offset = 0;
  const sorted = [...files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const file of sorted) {
    const name = Buffer.from(file.name, 'utf8');
    const crc = crc32(file.data);
    const compressed = deflateRawSync(file.data);
    const store = compressed.length >= file.data.length;
    const payload = store ? file.data : compressed;
    const method = store ? 0 : 8;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    parts.push(local, name, payload);
    centrals.push(central, name);
    offset += local.length + name.length + payload.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralBuf, eocd]);
}

export function safariManifest(manifest) {
  return {
    ...manifest,
    browser_specific_settings: {
      safari: {
        strict_min_version: SAFARI_MIN_VERSION
      }
    }
  };
}

async function writeTree(dir, files) {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const file of files) {
    const dest = path.join(dir, file.name);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, file.data);
  }
}

export async function build() {
  const root = repoRoot();
  const extensionDir = path.join(root, 'extension');
  const manifest = readManifest();
  const version = manifest.version;
  const buildNumber = appleBuildNumber(version);
  const files = [];
  for (const name of PACKAGE_FILES) {
    files.push({ name, data: await readFile(path.join(extensionDir, name)) });
  }

  const dist = path.join(root, 'dist');
  const chromeDir = path.join(dist, 'chrome');
  const safariDir = path.join(dist, 'safari');
  await writeTree(chromeDir, files);

  const safariFiles = files.map((file) => {
    if (file.name !== 'manifest.json') return file;
    const text = `${JSON.stringify(safariManifest(manifest), null, 2)}\n`;
    return { name: file.name, data: Buffer.from(text) };
  });
  await writeTree(safariDir, safariFiles);

  const zipName = `riseup-cashflow-${version}-chrome.zip`;
  const zipPath = path.join(dist, zipName);
  const zipBytes = zipFiles(files);
  await writeFile(zipPath, zipBytes);
  const hash = createHash('sha256').update(zipBytes).digest('hex');
  await writeFile(path.join(dist, `${zipName}.sha256`), `${hash}  ${zipName}\n`);

  const xcconfig = `// Generated from extension/manifest.json by scripts/build.mjs. Do not edit by hand.\nMARKETING_VERSION = ${version}\nCURRENT_PROJECT_VERSION = ${buildNumber}\n`;
  await writeFile(path.join(root, 'safari', 'Version.xcconfig'), xcconfig);

  return { version, buildNumber, zipPath, zipName, hash, chromeDir, safariDir };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  build().then((result) => {
    console.log(`Built ${result.zipName} (${result.hash})`);
    console.log(`Apple build number ${result.buildNumber}`);
  }).catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
