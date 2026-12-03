/**
 * Shows a forecast link on the Riseup app.
 * The graph itself lives on the extension forecast page.
 */
(function() {
  const BUTTON_ID = 'riseup-forecast-link';

  function isAppPage() {
    const host = location.hostname;
    if (host !== 'input.riseup.co.il') return false;
    return !/\/(login|signup|developer|auth)(\/|$)/.test(location.pathname);
  }

  function ensureStyles() {
    if (document.getElementById('riseup-forecast-link-style')) return;
    const style = document.createElement('style');
    style.id = 'riseup-forecast-link-style';
    style.textContent = [
      '#riseup-forecast-link{position:fixed !important;z-index:2147483647 !important;left:50% !important;bottom:24px !important;transform:translateX(-50%) !important;display:flex !important;align-items:center;justify-content:center;width:max-content;min-width:160px;height:48px;margin:0;padding:0 22px;border:0;border-radius:14px;background:#5d7afd;color:#fff;font-family:SimplerPro,sans-serif;font-size:16px;line-height:20px;font-weight:700;cursor:pointer;box-shadow:0 8px 24px rgba(32,33,37,.28);}'
    ].join('');
    (document.head || document.documentElement).appendChild(style);
  }

  function show() {
    if (!isAppPage()) {
      document.getElementById(BUTTON_ID)?.remove();
      return;
    }
    if (!document.body) return;
    if (document.getElementById(BUTTON_ID)) return;

    ensureStyles();
    const node = document.createElement('button');
    node.id = BUTTON_ID;
    node.type = 'button';
    node.textContent = 'תחזית יתרה';
    node.addEventListener('click', () => {
      // Safari's standard namespace is `browser` (promises). Chrome's is `chrome`.
      const message = { type: 'open-forecast' };
      if (typeof browser !== 'undefined' && browser.runtime) {
        const pending = browser.runtime.sendMessage(message);
        if (pending && typeof pending.then === 'function') pending.catch(() => {});
        return;
      }
      chrome.runtime.sendMessage(message, () => { void chrome.runtime.lastError; });
    });
    document.body.appendChild(node);
  }

  const observer = new MutationObserver(show);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('popstate', show);
  show();
  setInterval(show, 1000);
})();
