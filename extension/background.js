const TOKEN_KEY = 'riseupPat';

function openForecast() {
  const url = chrome.runtime.getURL('forecast.html');
  chrome.tabs.query({ url }, (tabs) => {
    const existing = tabs && tabs[0];
    if (existing) {
      chrome.tabs.update(existing.id, { active: true });
      if (existing.windowId != null) chrome.windows.update(existing.windowId, { focused: true });
      return;
    }
    chrome.tabs.create({ url });
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return;

  if (message.type === 'open-forecast') {
    openForecast();
    return;
  }

  if (message.type === 'get-token') {
    chrome.storage.local.get(TOKEN_KEY, (data) => {
      sendResponse({ token: (data && data[TOKEN_KEY]) || '' });
    });
    return true;
  }

  if (message.type === 'set-token') {
    chrome.storage.local.set({ [TOKEN_KEY]: message.token }, () => {
      const err = chrome.runtime.lastError;
      sendResponse({ ok: !err, error: err ? err.message : '' });
    });
    return true;
  }

  if (message.type === 'clear-token') {
    chrome.storage.local.remove(TOKEN_KEY, () => {
      const err = chrome.runtime.lastError;
      sendResponse({ ok: !err, error: err ? err.message : '' });
    });
    return true;
  }
});
