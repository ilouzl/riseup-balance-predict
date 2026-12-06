import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from './build.mjs';

export const CWS_SECRETS = [
  'CWS_EXTENSION_ID',
  'CWS_PUBLISHER_ID',
  'CWS_CLIENT_ID',
  'CWS_CLIENT_SECRET',
  'CWS_REFRESH_TOKEN'
];

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export function missingSecrets(env = process.env) {
  return CWS_SECRETS.filter((name) => !String(env[name] || '').trim());
}

export function redact(text) {
  return String(text)
    .replace(/ya29\.[A-Za-z0-9_\-]+/g, 'ya29.[redacted]')
    .replace(/"(access_token|refresh_token|id_token|client_secret)"\s*:\s*"[^"]*"/g, '"$1":"[redacted]"');
}

export function summarize(body) {
  if (!body || typeof body !== 'object') return body;
  const error = body.error && typeof body.error === 'object'
    ? { code: body.error.code, status: body.error.status, message: body.error.message }
    : body.error;
  return {
    uploadState: body.uploadState || body.lastAsyncUploadState || '',
    lastAsyncUploadState: body.lastAsyncUploadState || '',
    crxVersion: body.crxVersion || '',
    state: body.state || '',
    itemId: body.itemId || '',
    itemError: body.itemError || undefined,
    warningInfo: body.warningInfo || undefined,
    error
  };
}

function uploadState(body) {
  return (body && (body.uploadState || body.lastAsyncUploadState)) || '';
}

function assertIds(extensionId, publisherId) {
  if (!/^[a-p]{32}$/.test(extensionId)) {
    throw new Error('CWS_EXTENSION_ID must be the 32-character Chrome extension id (letters a through p).');
  }
  if (!/^[A-Za-z0-9._-]+$/.test(publisherId)) {
    throw new Error('CWS_PUBLISHER_ID has unexpected characters. Copy it from the Chrome Web Store publisher settings.');
  }
}

async function readResponse(response) {
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { error: { message: redact(text).slice(0, 400) } };
  }
  return { ok: response.ok, status: response.status, body };
}

async function accessToken(env) {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.CWS_CLIENT_ID,
      client_secret: env.CWS_CLIENT_SECRET,
      refresh_token: env.CWS_REFRESH_TOKEN,
      grant_type: 'refresh_token'
    })
  });
  const result = await readResponse(response);
  if (!result.ok || !result.body || !result.body.access_token) {
    throw new Error(`OAuth token request failed (${result.status}): ${JSON.stringify(summarize(result.body))}`);
  }
  return result.body.access_token;
}

async function pollStatus(url, token) {
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const result = await readResponse(response);
    if (!result.ok) {
      throw new Error(`fetchStatus failed (${result.status}): ${JSON.stringify(summarize(result.body))}`);
    }
    const state = uploadState(result.body);
    console.log(`Chrome Web Store upload state: ${state || 'unknown'} (check ${attempt})`);
    if (state === 'SUCCEEDED') return result.body;
    if (state === 'FAILED' || state === 'NOT_FOUND') {
      throw new Error(`Chrome Web Store upload ${state}: ${JSON.stringify(summarize(result.body))}`);
    }
    if (state && state !== 'IN_PROGRESS' && state !== 'UPLOAD_IN_PROGRESS' && state !== 'UPLOAD_STATE_UNSPECIFIED') {
      throw new Error(`Unexpected upload state ${state}: ${JSON.stringify(summarize(result.body))}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  throw new Error('Chrome Web Store upload was still in progress after 5 minutes.');
}

export async function uploadChromeWebStore(env, zipPath) {
  const extensionId = env.CWS_EXTENSION_ID.trim();
  const publisherId = env.CWS_PUBLISHER_ID.trim();
  assertIds(extensionId, publisherId);
  const token = await accessToken(env);
  const item = `publishers/${encodeURIComponent(publisherId)}/items/${encodeURIComponent(extensionId)}`;
  const zip = await readFile(zipPath);
  const upload = await fetch(`https://chromewebstore.googleapis.com/upload/v2/${item}:upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/octet-stream'
    },
    body: zip
  });
  const uploaded = await readResponse(upload);
  console.log(`Chrome Web Store upload response (${uploaded.status}): ${JSON.stringify(summarize(uploaded.body))}`);
  if (!uploaded.ok) {
    throw new Error(`Chrome Web Store upload failed (${uploaded.status}).`);
  }
  let state = uploadState(uploaded.body);
  if (state === 'IN_PROGRESS' || state === 'UPLOAD_IN_PROGRESS' || !state) {
    const statusUrl = `https://chromewebstore.googleapis.com/v2/${item}:fetchStatus`;
    const finished = await pollStatus(statusUrl, token);
    state = uploadState(finished);
  }
  if (state !== 'SUCCEEDED') {
    throw new Error(`Chrome Web Store upload did not succeed (state ${state || 'empty'}).`);
  }
  const published = await fetch(`https://chromewebstore.googleapis.com/v2/${item}:publish`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ publishType: 'DEFAULT_PUBLISH' })
  });
  const result = await readResponse(published);
  console.log(`Chrome Web Store publish response (${result.status}): ${JSON.stringify(summarize(result.body))}`);
  if (!result.ok) {
    throw new Error(`Chrome Web Store publish failed (${result.status}). The package was uploaded. Publish it from the dashboard or re-run this workflow.`);
  }
  console.log('Chrome Web Store publish submitted. The new version goes to review and is published when it passes.');
}

async function main() {
  if (process.env.PUBLISH === 'false') {
    console.log('Chrome Web Store upload skipped: this run was dispatched with publish set to false.');
    return;
  }
  const missing = missingSecrets();
  if (missing.length) {
    console.log(`Chrome Web Store upload skipped: missing GitHub Actions secrets: ${missing.join(', ')}.`);
    console.log('The zip is still attached to the GitHub Release. Add the secrets and re-run to publish.');
    return;
  }
  const built = await build();
  const zipPath = path.resolve(built.zipPath);
  await uploadChromeWebStore(process.env, zipPath);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith(`${path.sep}scripts${path.sep}cws-upload.mjs`);
if (isMain) {
  main().catch((err) => {
    console.error(redact(err.message || String(err)));
    process.exit(1);
  });
}
