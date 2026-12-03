importScripts('ext-api.js');

const ext = globalThis.ext;
const TOKEN_KEY = 'riseupPat';

function normalizeStoredToken(value) {
  if (typeof value !== 'string') return '';
  let token = value.trim();
  if (token.startsWith('RISEUP_PAT=')) token = token.slice('RISEUP_PAT='.length).trim();
  if ((token.startsWith('"') && token.endsWith('"')) || (token.startsWith("'") && token.endsWith("'"))) {
    token = token.slice(1, -1).trim();
  }
  if (!token.startsWith('riseup_pat_')) return '';
  return token;
}

async function openForecast() {
  const url = ext.runtime.getURL('forecast.html');
  try {
    const tabs = await ext.invoke(ext.tabs, 'query', { url });
    const existing = Array.isArray(tabs) ? tabs[0] : null;
    if (existing && existing.id != null) {
      await ext.invoke(ext.tabs, 'update', existing.id, { active: true });
      // iOS Safari has no windows API. Focusing the tab is enough there.
      if (existing.windowId != null && ext.windows && typeof ext.windows.update === 'function') {
        try {
          await ext.invoke(ext.windows, 'update', existing.windowId, { focused: true });
        } catch (err) {
          // Keep the forecast tab even when the host cannot focus a window.
        }
      }
      return;
    }
  } catch (err) {
    // Fall through and open a new tab.
  }
  await ext.invoke(ext.tabs, 'create', { url });
}

function reply(sendResponse, task) {
  task.then(
    (value) => sendResponse(value),
    (err) => sendResponse({ ok: false, error: err.message || String(err) })
  );
  return true;
}

ext.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return;

  if (message.type === 'open-forecast') {
    openForecast().catch(() => {});
    return;
  }

  if (message.type === 'get-token') {
    return reply(sendResponse, ext.invoke(ext.storage.local, 'get', TOKEN_KEY).then((data) => ({
      token: (data && data[TOKEN_KEY]) || ''
    })));
  }

  if (message.type === 'set-token') {
    const token = normalizeStoredToken(message.token);
    if (!token) {
      sendResponse({ ok: false, error: 'האסימון צריך להתחיל ב-riseup_pat_.' });
      return;
    }
    return reply(sendResponse, ext.invoke(ext.storage.local, 'set', { [TOKEN_KEY]: token }).then(() => ({
      ok: true,
      error: ''
    })));
  }

  if (message.type === 'clear-token') {
    return reply(sendResponse, ext.invoke(ext.storage.local, 'remove', TOKEN_KEY).then(() => ({
      ok: true,
      error: ''
    })));
  }
});
