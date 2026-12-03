importScripts('ext-api.js');

const TOKEN_KEY = 'riseupPat';
const ext = globalThis.riseupExt;

function normalizeStoredToken(value) {
  const token = ext.normalizeToken(value);
  if (!token.startsWith('riseup_pat_')) return '';
  return token;
}

async function openForecast() {
  const url = ext.getURL('forecast.html');
  const tabs = await ext.tabsQuery({ url });
  const existing = tabs && tabs[0];
  if (existing) {
    await ext.tabsUpdate(existing.id, { active: true });
    if (existing.windowId != null) await ext.windowsUpdate(existing.windowId, { focused: true });
    return;
  }
  await ext.tabsCreate({ url });
}

ext.addMessageListener(async (message) => {
  if (!message || typeof message !== 'object') return {};

  if (message.type === 'open-forecast') {
    await openForecast();
    return {};
  }

  if (message.type === 'get-token') {
    const data = await ext.storageLocalGet(TOKEN_KEY);
    return { token: (data && data[TOKEN_KEY]) || '' };
  }

  if (message.type === 'set-token') {
    const token = normalizeStoredToken(message.token);
    if (!token) return { ok: false, error: 'האסימון צריך להתחיל ב-riseup_pat_.' };
    await ext.storageLocalSet({ [TOKEN_KEY]: token });
    return { ok: true, error: '' };
  }

  if (message.type === 'clear-token') {
    await ext.storageLocalRemove(TOKEN_KEY);
    return { ok: true, error: '' };
  }

  return {};
});
