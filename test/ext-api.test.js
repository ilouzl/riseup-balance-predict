const assert = require('assert');
const { createRiseupExt } = require('../extension/ext-api.js');

function callbackChrome() {
  const calls = [];
  const chrome = {
    runtime: {
      lastError: null,
      getURL: (path) => 'chrome-extension://test/' + path,
      sendMessage(message, callback) {
        calls.push(['runtime.sendMessage', message]);
        callback({ ok: true });
      },
      onMessage: { addListener() {} }
    },
    storage: {
      local: {
        get(keys, callback) {
          calls.push(['storage.local.get', keys]);
          callback({ riseupPat: 'riseup_pat_stored' });
        },
        set(items, callback) {
          calls.push(['storage.local.set', Object.keys(items)]);
          callback();
        },
        remove(keys, callback) {
          calls.push(['storage.local.remove', keys]);
          callback();
        }
      },
      sync: {
        get() { throw new Error('sync get'); },
        set() { throw new Error('sync set'); },
        remove() { throw new Error('sync remove'); }
      }
    },
    tabs: {
      query(q, callback) { calls.push(['tabs.query']); callback([]); },
      update(id, props, callback) { calls.push(['tabs.update']); callback({}); },
      create(props, callback) { calls.push(['tabs.create']); callback({}); }
    },
    windows: {
      update(id, props, callback) { calls.push(['windows.update']); callback({}); }
    }
  };
  return { calls, api: createRiseupExt({ chrome }) };
}

function promiseBrowser() {
  const calls = [];
  const area = {
    async get(keys) { calls.push(['storage.local.get', keys]); return { riseupPat: 'riseup_pat_stored' }; },
    async set(items) { calls.push(['storage.local.set', Object.keys(items)]); },
    async remove(keys) { calls.push(['storage.local.remove', keys]); }
  };
  const browser = {
    runtime: {
      getURL: (path) => 'safari-web-extension://test/' + path,
      sendMessage(message) {
        calls.push(['runtime.sendMessage', message]);
        return Promise.resolve({ ok: true });
      },
      onMessage: { addListener() {} }
    },
    storage: { local: area },
    tabs: {
      query() { return Promise.resolve([]); },
      update() { return Promise.resolve({}); },
      create() { return Promise.resolve({}); }
    },
    windows: { update() { return Promise.resolve({}); } }
  };
  return { calls, api: createRiseupExt({ browser, chrome: browser }) };
}

(async () => {
  const chromeApi = callbackChrome().api;
  assert.strictEqual(chromeApi.normalizeToken('  "riseup_pat_example"  '), 'riseup_pat_example');
  assert.strictEqual(chromeApi.normalizeToken("RISEUP_PAT='riseup_pat_example'"), 'riseup_pat_example');
  assert.strictEqual(chromeApi.normalizeToken(null), '');
  assert.strictEqual(chromeApi.scopeDetail(null), '');
  assert.strictEqual(chromeApi.scopeDetail({ required: '<script>' }), '');
  assert.strictEqual(chromeApi.scopeDetail({ error: 'secret account' }), '');
  assert.ok(chromeApi.scopeDetail({ required: 'budget:read', availableOnToken: ['balances:read', '<script>'] }).includes('budget:read'));
  assert.ok(!chromeApi.scopeDetail({ required: 'budget:read', availableOnToken: ['balances:read', '<script>'] }).includes('script'));
  assert.strictEqual(chromeApi.storageSync, undefined);

  const stored = await chromeApi.storageLocalGet('riseupPat');
  assert.strictEqual(stored.riseupPat, 'riseup_pat_stored');
  await chromeApi.storageLocalSet({ riseupPat: 'riseup_pat_example' });
  await chromeApi.storageLocalRemove('riseupPat');

  const safari = promiseBrowser();
  const viaBrowser = await safari.api.storageLocalGet('riseupPat');
  assert.strictEqual(viaBrowser.riseupPat, 'riseup_pat_stored');
  assert.deepStrictEqual(safari.calls[0], ['storage.local.get', 'riseupPat']);
  const sent = await safari.api.sendMessage({ type: 'get-token' });
  assert.strictEqual(sent.ok, true);

  const once = callbackChrome();
  await once.api.storageLocalGet('riseupPat');
  assert.strictEqual(once.calls.filter(call => call[0] === 'storage.local.get').length, 1);

  console.log('ext-api tests passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
