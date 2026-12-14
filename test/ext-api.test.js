const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const extApiSource = fs.readFileSync(path.join(root, 'extension', 'ext-api.js'), 'utf8');
const forecastSource = fs.readFileSync(path.join(root, 'extension', 'forecast.js'), 'utf8');

function loadExt(host) {
  const context = vm.createContext(host);
  vm.runInContext(extApiSource, context, { filename: 'ext-api.js' });
  return context.ext;
}

function loadForecastHelpers() {
  const calls = [];
  const storage = { riseupPat: '' };
  const host = {
    chrome: {
      runtime: {
        lastError: null,
        getURL(file) { return 'chrome-extension://test/' + file; },
        sendMessage(message, callback) {
          calls.push(['sendMessage', message.type]);
          if (message.type === 'get-token') callback({ token: storage.riseupPat });
          else if (message.type === 'set-token') {
            storage.riseupPat = message.token;
            callback({ ok: true, error: '' });
          } else if (message.type === 'clear-token') {
            storage.riseupPat = '';
            callback({ ok: true, error: '' });
          } else callback({});
        },
        onMessage: { addListener() {} }
      },
      storage: {
        local: {
          get(key, callback) {
            calls.push(['storage.local.get', key]);
            callback({ [key]: storage[key] || '' });
          },
          set(items, callback) {
            calls.push(['storage.local.set', Object.keys(items)]);
            Object.assign(storage, items);
            callback();
          },
          remove(key, callback) {
            calls.push(['storage.local.remove', key]);
            delete storage[key];
            callback();
          }
        },
        sync: {
          get() { throw new Error('sync get'); },
          set() { throw new Error('sync set'); }
        }
      },
      tabs: { query() {}, update() {}, create() {} }
    }
  };
  const context = vm.createContext(host);
  context.globalThis = context;
  vm.runInContext(extApiSource, context, { filename: 'ext-api.js' });
  const node = () => ({
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {},
    appendChild() {},
    replaceChildren() {},
    set textContent(value) { this._text = value; },
    get textContent() { return this._text || ''; },
    value: '',
    disabled: false,
    open: false,
    innerHTML: ''
  });
  context.document = {
    getElementById() { return node(); }
  };
  context.requestAnimationFrame = (fn) => fn();
  context.fetch = () => Promise.reject(new Error('network'));
  context.URL = URL;
  vm.runInContext(forecastSource, context, { filename: 'forecast.js' });
  return { context, calls, storage };
}

(async () => {
  let creates = 0;
  const callbackExt = loadExt({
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
          get(key, callback) { callback({ [key]: 'stored' }); }
        }
      }
    }
  });
  const created = await callbackExt.invoke(callbackExt.tabs, 'create', { url: 'forecast.html' });
  assert.equal(creates, 1);
  assert.equal(created.url, 'forecast.html');
  assert.equal(callbackExt.storage.sync, undefined);

  const promiseExt = loadExt({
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
  const stored = await promiseExt.invoke(promiseExt.storage.local, 'get', 'riseupPat');
  assert.equal(stored.riseupPat, 'from-promise');
  assert.equal(promiseExt.windows, null);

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
  const failing = loadExt({ chrome });
  await assert.rejects(failing.invoke(failing.storage.local, 'set', { riseupPat: 'x' }), /quota/);

  const page = loadForecastHelpers();
  const sample = 'riseup_pat_' + 'example';
  assert.equal(page.context.normalizeToken('  "' + sample + '"  '), sample);
  assert.equal(page.context.normalizeToken("RISEUP_PAT='" + sample + "'"), sample);
  assert.equal(page.context.normalizeToken(null), '');
  assert.equal(page.context.scopeDetail(null), '');
  assert.equal(page.context.scopeDetail({ required: '<script>' }), '');
  assert.equal(page.context.scopeDetail({ error: 'secret account' }), '');
  const detail = page.context.scopeDetail({
    required: 'budget:read',
    availableOnToken: ['balances:read', '<script>']
  });
  assert.ok(detail.includes('budget:read'));
  assert.ok(detail.includes('balances:read'));
  assert.ok(!detail.includes('script'));
  assert.ok(!page.calls.some(call => String(call[0]).includes('sync')));

  console.log('ext-api tests passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
