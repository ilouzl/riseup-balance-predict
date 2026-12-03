/**
 * Chrome exposes `chrome` (callbacks). Safari exposes `browser` (promises)
 * and also `chrome`. Prefer `browser` when it is there so one call path
 * works in both. Storage helpers only touch `storage.local`.
 */
(function (global) {
  const KNOWN_SCOPES = [
    'budget:read',
    'balances:read',
    'mortgages:read',
    'benchmarks:read',
    'savings-investments:read',
    'loans:read'
  ];

  function createRiseupExt(root) {
    const useBrowser = !!(root.browser && root.browser.runtime);
    const ns = useBrowser ? root.browser : root.chrome;
    if (!ns || !ns.runtime || !ns.storage || !ns.storage.local) {
      throw new Error('Extension APIs are unavailable.');
    }

    function promisify(fn, args) {
      if (useBrowser) return Promise.resolve().then(() => fn.apply(null, args));
      return new Promise((resolve, reject) => {
        fn.apply(null, args.concat([function (value) {
          const err = root.chrome && root.chrome.runtime && root.chrome.runtime.lastError;
          if (err) reject(new Error(err.message || String(err)));
          else resolve(value);
        }]));
      });
    }

    function normalizeToken(value) {
      if (typeof value !== 'string') return '';
      let token = value.trim();
      if (token.startsWith('RISEUP_PAT=')) token = token.slice('RISEUP_PAT='.length).trim();
      if ((token.startsWith('"') && token.endsWith('"')) || (token.startsWith("'") && token.endsWith("'"))) {
        token = token.slice(1, -1).trim();
      }
      return token;
    }

    // 403 bodies may include `required` (documented for future-balances).
    // Only echo scope names from the public docs. Never echo other fields.
    function scopeDetail(body) {
      if (!body || typeof body !== 'object') return '';
      if (!KNOWN_SCOPES.includes(body.required)) return '';
      let detail = ' חסרה הרשאה: ' + body.required + '.';
      if (Array.isArray(body.availableOnToken)) {
        const have = body.availableOnToken.filter(scope => KNOWN_SCOPES.includes(scope));
        if (have.length) detail += ' יש לאסימון: ' + have.join(', ') + '.';
      }
      return detail;
    }

    function storageLocalGet(keys) {
      return promisify(ns.storage.local.get.bind(ns.storage.local), [keys]);
    }

    function storageLocalSet(items) {
      return promisify(ns.storage.local.set.bind(ns.storage.local), [items]);
    }

    function storageLocalRemove(keys) {
      return promisify(ns.storage.local.remove.bind(ns.storage.local), [keys]);
    }

    function sendMessage(message) {
      return promisify(ns.runtime.sendMessage.bind(ns.runtime), [message]);
    }

    function getURL(path) {
      return ns.runtime.getURL(path);
    }

    function tabsQuery(query) {
      return promisify(ns.tabs.query.bind(ns.tabs), [query]);
    }

    function tabsUpdate(tabId, props) {
      return promisify(ns.tabs.update.bind(ns.tabs), [tabId, props]);
    }

    function tabsCreate(props) {
      return promisify(ns.tabs.create.bind(ns.tabs), [props]);
    }

    function windowsUpdate(windowId, props) {
      return promisify(ns.windows.update.bind(ns.windows), [windowId, props]);
    }

    function addMessageListener(handler) {
      const chromeRuntime = root.chrome && root.chrome.runtime;
      if (chromeRuntime && chromeRuntime.onMessage) {
        chromeRuntime.onMessage.addListener((message, sender, sendResponse) => {
          Promise.resolve()
            .then(() => handler(message, sender))
            .then(
              value => sendResponse(value == null ? {} : value),
              err => sendResponse({ ok: false, error: err && err.message ? String(err.message) : '' })
            );
          return true;
        });
        return;
      }
      ns.runtime.onMessage.addListener((message, sender) => handler(message, sender));
    }

    return {
      normalizeToken,
      scopeDetail,
      storageLocalGet,
      storageLocalSet,
      storageLocalRemove,
      sendMessage,
      getURL,
      tabsQuery,
      tabsUpdate,
      tabsCreate,
      windowsUpdate,
      addMessageListener
    };
  }

  if (typeof module !== 'undefined' && module.exports && typeof process !== 'undefined' && process.versions && process.versions.node) {
    module.exports = { createRiseupExt };
  }

  if ((global.browser && global.browser.runtime) || (global.chrome && global.chrome.runtime)) {
    global.riseupExt = createRiseupExt(global);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
