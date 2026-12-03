import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { PACKAGE_FILES } from './build.mjs';
import { readManifest, repoRoot } from './version.mjs';

const root = repoRoot();
const errors = [];

function fail(message) {
  errors.push(message);
}

const ALLOWED_PERMISSIONS = new Set(['storage', 'tabs']);
const ALLOWED_HOSTS = new Set([
  '*://*.riseup.co.il/*',
  '*://input.riseup.co.il/*'
]);
const OWNED_SCRIPTS = ['background.js', 'content.js', 'forecast.js'];
const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/ya29\.[A-Za-z0-9_\-]+/, 'Google access token'],
  [/riseup_pat_[A-Za-z0-9]{6,}/, 'RiseUp personal access token']
];

function walk(dir, found = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, found);
    else found.push(full);
  }
  return found;
}

function checkManifest(manifest) {
  if (manifest.manifest_version !== 3) fail('manifest_version must be 3');
  for (const key of ['name', 'version', 'description', 'background', 'icons']) {
    if (!manifest[key]) fail(`manifest.json is missing ${key}`);
  }
  if (!manifest.icons || !manifest.icons['128']) fail('manifest.json needs a 128px icon for the Chrome Web Store');
  if (manifest.browser_specific_settings) {
    fail('Keep Safari-only keys out of extension/manifest.json. The build adds them to the Safari package.');
  }
  const permissions = manifest.permissions || [];
  for (const permission of permissions) {
    if (!ALLOWED_PERMISSIONS.has(permission)) fail(`Unexpected permission "${permission}"`);
  }
  if (!permissions.includes('storage') || !permissions.includes('tabs')) {
    fail('storage and tabs permissions are required');
  }
  const hosts = manifest.host_permissions || [];
  if (!hosts.length) fail('host_permissions is empty');
  for (const host of hosts) {
    if (!ALLOWED_HOSTS.has(host)) fail(`Unexpected host permission "${host}"`);
  }
  const worker = manifest.background && manifest.background.service_worker;
  if (worker !== 'background.js') fail('background.service_worker must be background.js');
  if (manifest.background.scripts || manifest.background.page) {
    fail('Use the MV3 service worker only. Safari 16.4+ and Chrome both load it.');
  }
  const scripts = manifest.content_scripts || [];
  if (scripts.length !== 1) fail('Expected one content script entry');
  const js = (scripts[0] && scripts[0].js) || [];
  if (js[0] !== 'ext-api.js' || !js.includes('content.js')) {
    fail('content_scripts must load ext-api.js before content.js');
  }
  for (const name of js) {
    if (!PACKAGE_FILES.includes(name)) fail(`Content script ${name} is not in the package allowlist`);
  }
  for (const icon of Object.values(manifest.icons || {})) {
    if (!PACKAGE_FILES.includes(icon)) fail(`Icon ${icon} is not in the package allowlist`);
  }
}

function checkSources() {
  const extensionDir = path.join(root, 'extension');
  for (const name of PACKAGE_FILES) {
    try {
      statSync(path.join(extensionDir, name));
    } catch {
      fail(`Package file is missing: extension/${name}`);
    }
  }
  for (const name of OWNED_SCRIPTS) {
    const text = readFileSync(path.join(extensionDir, name), 'utf8');
    if (/\bchrome\s*\./.test(text) || /\bbrowser\s*\./.test(text)) {
      fail(`${name} should call the ext shim instead of chrome.* or browser.*`);
    }
  }
  for (const file of walk(extensionDir)) {
    if (!file.endsWith('.js') && !file.endsWith('.html') && !file.endsWith('.txt') && !file.endsWith('.json')) continue;
    const text = readFileSync(file, 'utf8');
    for (const [pattern, label] of SECRET_PATTERNS) {
      if (pattern.test(text)) fail(`${path.relative(root, file)} contains a ${label}`);
    }
  }
  const htmlFiles = walk(extensionDir).filter((file) => file.endsWith('.html'));
  for (const file of htmlFiles) {
    const text = readFileSync(file, 'utf8');
    if (/<script[^>]+src\s*=\s*["']https?:/i.test(text)) {
      fail(`${path.relative(root, file)} loads a remote script. Store packages must be self-contained.`);
    }
  }
  const forecast = readFileSync(path.join(extensionDir, 'forecast.html'), 'utf8');
  if (!forecast.includes('src="ext-api.js"') || forecast.indexOf('ext-api.js') > forecast.indexOf('forecast.js')) {
    fail('forecast.html must load ext-api.js before forecast.js');
  }
  for (const name of walk(extensionDir).filter((file) => file.endsWith('.js') && !file.endsWith('.min.js'))) {
    const result = spawnSync(process.execPath, ['--check', name], { encoding: 'utf8' });
    if (result.status !== 0) fail(`Syntax error in ${path.relative(root, name)}: ${result.stderr.trim()}`);
  }
}

function checkProject() {
  const project = path.join(root, 'safari', 'RiseupCashflow.xcodeproj', 'project.pbxproj');
  const text = readFileSync(project, 'utf8');
  let depth = 0;
  for (const char of text) {
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    if (depth < 0) break;
  }
  if (depth !== 0) fail('safari/RiseupCashflow.xcodeproj/project.pbxproj has unbalanced braces');
  const defined = [...text.matchAll(/^\t+([A-F0-9]{24}) \/\*.*\*\/ = \{/gm)].map((match) => match[1]);
  const seen = new Set();
  for (const id of defined) {
    if (seen.has(id)) fail(`Duplicate Xcode object id ${id}`);
    seen.add(id);
  }
  const schemeDir = path.join(root, 'safari', 'RiseupCashflow.xcodeproj', 'xcshareddata', 'xcschemes');
  for (const scheme of readdirSync(schemeDir)) {
    const schemeText = readFileSync(path.join(schemeDir, scheme), 'utf8');
    for (const match of schemeText.matchAll(/BlueprintIdentifier = "([A-F0-9]+)"/g)) {
      if (!seen.has(match[1])) fail(`${scheme} points at a missing target ${match[1]}`);
    }
  }
  for (const needle of [
    'RiseupCashflow-macOS',
    'RiseupCashflow-iOS',
    'RiseupCashflowExtension-macOS',
    'RiseupCashflowExtension-iOS',
    'copy-web-resources.sh',
    'com.ilouzl.riseup-cashflow',
    'Version.xcconfig'
  ]) {
    if (!text.includes(needle)) fail(`Xcode project is missing ${needle}`);
  }
  const info = readFileSync(path.join(root, 'safari', 'Extension', 'Info.plist'), 'utf8');
  if (!info.includes('com.apple.Safari.web-extension')) fail('Safari extension Info.plist is missing the web-extension point');
  if (!info.includes('$(PRODUCT_BUNDLE_IDENTIFIER)')) fail('Safari extension Info.plist must set CFBundleIdentifier from PRODUCT_BUNDLE_IDENTIFIER');
  for (const script of ['scripts/safari-build-unsigned.sh', 'scripts/safari-upload.sh', 'scripts/github-release.sh', 'scripts/check-tag.sh', 'safari/scripts/copy-web-resources.sh']) {
    const result = spawnSync('bash', ['-n', path.join(root, script)], { encoding: 'utf8' });
    if (result.status !== 0) fail(`Shell syntax error in ${script}: ${result.stderr.trim()}`);
  }
}

export function validate() {
  errors.length = 0;
  let manifest;
  try {
    manifest = readManifest();
    checkManifest(manifest);
  } catch (err) {
    fail(`extension/manifest.json: ${err.message}`);
  }
  checkSources();
  checkProject();
  return errors;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(root, 'scripts', 'validate.mjs');
if (isMain) {
  const found = validate();
  if (found.length) {
    for (const message of found) console.error(`error: ${message}`);
    process.exit(1);
  }
  console.log('Manifest, sources, and the Safari project look consistent.');
}
