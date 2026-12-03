/**
 * One entry point for the WebExtension namespace.
 *
 * Chrome calls these APIs with callbacks. Safari implements the same
 * chrome.* namespace and also browser.*, sometimes only as a promise.
 * invoke() uses whichever form the host actually accepts, and it calls
 * each API once.
 */
(function (global) {
  const root = global.chrome || global.browser || {};

  function lastError() {
    const namespaces = [global.chrome, global.browser];
    for (let i = 0; i < namespaces.length; i += 1) {
      const namespace = namespaces[i];
      const err = namespace && namespace.runtime && namespace.runtime.lastError;
      if (err) return new Error(err.message || String(err));
    }
    return null;
  }

  function invoke(target, name) {
    const fn = target && target[name];
    const args = Array.prototype.slice.call(arguments, 2);
    if (typeof fn !== 'function') {
      return Promise.reject(new Error('WebExtension API is missing: ' + name));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      function finish(err, value) {
        if (settled) return;
        settled = true;
        if (err) reject(err instanceof Error ? err : new Error(String(err && err.message || err)));
        else resolve(value);
      }
      function useReturn(returned) {
        if (returned && typeof returned.then === 'function') {
          returned.then(
            (value) => finish(null, value),
            (err) => finish(err)
          );
        }
      }
      try {
        useReturn(fn.apply(target, args.concat([function (value) {
          finish(lastError(), value);
        }])));
      } catch (callbackError) {
        try {
          useReturn(fn.apply(target, args));
        } catch (promiseError) {
          finish(promiseError || callbackError);
        }
      }
    });
  }

  global.ext = {
    runtime: root.runtime || null,
    storage: root.storage || null,
    tabs: root.tabs || null,
    windows: (global.chrome && global.chrome.windows) || (global.browser && global.browser.windows) || null,
    invoke
  };
})(globalThis);
