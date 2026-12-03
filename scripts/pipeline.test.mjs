import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { build, PACKAGE_FILES, safariManifest, zipFiles } from './build.mjs';
import { missingSecrets, redact, summarize } from './cws-upload.mjs';
import { validate } from './validate.mjs';
import { appleBuildNumber, readVersion } from './version.mjs';

const extApi = readFileSync(new URL('../extension/ext-api.js', import.meta.url), 'utf8');

function loadExt(host) {
  const context = vm.createContext(host);
  vm.runInContext(extApi, context, { filename: 'ext-api.js' });
  return context.ext;
}

test('extension calls are made once and accept a callback', async () => {
  let creates = 0;
  const ext = loadExt({
    chrome: {
      runtime: { lastError: null },
      tabs: {
        create(props, callback) {
          creates += 1;
          callback({ id: creates, url: props.url });
        }
      },
      storage: {
        local: {
          get(key, callback) {
            callback({ [key]: 'stored' });
          }
        }
      }
    }
  });
  const created = await ext.invoke(ext.tabs, 'create', { url: 'forecast.html' });
  assert.equal(creates, 1);
  assert.equal(created.url, 'forecast.html');
  const stored = await ext.invoke(ext.storage.local, 'get', 'riseupPat');
  assert.equal(stored.riseupPat, 'stored');
});

test('a promise-only host is used when a callback is refused', async () => {
  const ext = loadExt({
    browser: {
      runtime: { lastError: null },
      storage: {
        local: {
          get(key, callback) {
            if (typeof callback === 'function') throw new Error('callback refused');
            return Promise.resolve({ [key]: 'from-promise' });
          }
        }
      }
    }
  });
  const stored = await ext.invoke(ext.storage.local, 'get', 'riseupPat');
  assert.equal(stored.riseupPat, 'from-promise');
  assert.equal(ext.windows, null);
});

test('runtime.lastError rejects the call', async () => {
  const chrome = {
    runtime: { lastError: null },
    storage: {
      local: {
        set(_value, callback) {
          chrome.runtime.lastError = { message: 'quota' };
          callback();
        }
      }
    }
  };
  const ext = loadExt({ chrome });
  await assert.rejects(ext.invoke(ext.storage.local, 'set', { riseupPat: 'x' }), /quota/);
});

test('the manifest version is the only version', () => {
  const parsed = readVersion();
  assert.equal(parsed.version, '1.6');
  assert.equal(parsed.tag, 'v1.6');
  assert.equal(parsed.appleBuildNumber, 1_060_000);
  assert.equal(appleBuildNumber('1.6.1'), 1_060_100);
  assert.equal(appleBuildNumber('1.10'), 1_100_000);
  assert.ok(appleBuildNumber('1.10') > appleBuildNumber('1.9'));
  assert.throws(() => appleBuildNumber('01.2'), /Unsupported extension version/);
});

test('Chrome Web Store secrets are reported by name only', () => {
  assert.deepEqual(missingSecrets({}), [
    'CWS_EXTENSION_ID',
    'CWS_PUBLISHER_ID',
    'CWS_CLIENT_ID',
    'CWS_CLIENT_SECRET',
    'CWS_REFRESH_TOKEN'
  ]);
  assert.deepEqual(missingSecrets({
    CWS_EXTENSION_ID: 'a'.repeat(32),
    CWS_PUBLISHER_ID: 'pub',
    CWS_CLIENT_ID: 'id',
    CWS_CLIENT_SECRET: 'secret',
    CWS_REFRESH_TOKEN: 'refresh'
  }), []);
  const hidden = redact('{"access_token":"ya29.secret-value","refresh_token":"1/raw"}');
  assert.equal(hidden.includes('secret-value'), false);
  assert.equal(hidden.includes('1/raw'), false);
  assert.equal(summarize({ uploadState: 'SUCCEEDED', crxVersion: '1.6' }).crxVersion, '1.6');
});

test('Safari manifest settings stay out of the Chrome package', () => {
  const source = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
  const safari = safariManifest(source);
  assert.equal(source.browser_specific_settings, undefined);
  assert.equal(safari.browser_specific_settings.safari.strict_min_version, '16.4');
  const packed = PACKAGE_FILES.map((name) => ({
    name,
    data: readFileSync(new URL(`../extension/${name}`, import.meta.url))
  }));
  assert.ok(zipFiles(packed).equals(zipFiles(packed)));
});

test('the source validates and the zip leaves dev files out', async () => {
  assert.deepEqual(validate(), []);
  const built = await build();
  const xcconfig = readFileSync(new URL('../safari/Version.xcconfig', import.meta.url), 'utf8');
  assert.match(xcconfig, /^MARKETING_VERSION = 1\.6$/m);
  assert.match(xcconfig, /^CURRENT_PROJECT_VERSION = 1060000$/m);
  const safari = JSON.parse(readFileSync(built.safariDir + '/manifest.json', 'utf8'));
  assert.equal(safari.browser_specific_settings.safari.strict_min_version, '16.4');

  const report = JSON.parse(execFileSync('python3', ['-c', `
import json, sys, zipfile
archive = zipfile.ZipFile(sys.argv[1])
manifest = json.loads(archive.read("manifest.json"))
if "browser_specific_settings" in manifest:
    raise SystemExit("Safari settings leaked into the Chrome zip")
json.dump({"names": archive.namelist(), "version": manifest["version"]}, sys.stdout)
`, built.zipPath], { encoding: 'utf8' }));
  assert.equal(report.version, '1.6');
  assert.deepEqual([...report.names].sort(), [...PACKAGE_FILES].sort());
  for (const banned of ['graph.py', 'graph.js', 'test.html', 'chartjs-adapter-date-fns.bundle.min.js', 'requirements.txt']) {
    assert.equal(report.names.includes(banned), false);
  }
  assert.equal(readFileSync(`${built.zipPath}.sha256`, 'utf8'), `${built.hash}  ${built.zipName}\n`);

  execFileSync('python3', ['-c', `
import struct, zlib, pathlib, sys
def pixels(path):
    data = pathlib.Path(path).read_bytes()
    if data[:8] != bytes([137, 80, 78, 71, 13, 10, 26, 10]):
        raise SystemExit("not a png: " + path)
    pos = 8
    width = height = None
    idat = b""
    while pos < len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        tag = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + length]
        if tag == b"IHDR":
            width, height = struct.unpack(">II", chunk[:8])
        elif tag == b"IDAT":
            idat += chunk
        elif tag == b"IEND":
            break
        pos += 12 + length
    raw = zlib.decompress(idat)
    rows = []
    cursor = 0
    stride = width * 4
    for _ in range(height):
        if raw[cursor] != 0:
            raise SystemExit("unexpected png filter in " + path)
        cursor += 1
        rows.append(raw[cursor:cursor + stride])
        cursor += stride
    return width, height, rows
width, height, rows = pixels("safari/iOS/Assets.xcassets/AppIcon.appiconset/icon_1024.png")
if (width, height) != (1024, 1024) or rows[0][:4] != bytes((93, 122, 253, 255)):
    raise SystemExit("iOS icon must be an opaque full-bleed square")
ext_width, ext_height, _ext_rows = pixels("extension/icons/icon-128.png")
if (ext_width, ext_height) != (128, 128):
    raise SystemExit("extension icon 128 has the wrong size")
`]);
});
