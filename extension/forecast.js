const API_ORIGIN = 'https://input.riseup.co.il';
const TOKEN_KEY = 'riseupPat';
const ext = globalThis.ext;

const gate = document.getElementById('gate');
const graphCard = document.getElementById('graph');
const tokenForm = document.getElementById('token-form');
const tokenInput = document.getElementById('token');
const gateError = document.getElementById('gate-error');
const accountSelect = document.getElementById('account');
const stats = document.getElementById('stats');
const note = document.getElementById('note');
const range = document.getElementById('range');
const dayPanel = document.getElementById('day-panel');
const txList = document.getElementById('tx-list');
const txSummary = document.getElementById('tx-summary');
const dayList = document.getElementById('day-list');

let chart;
let accounts = [];
let selectedId = '';
let dayIndex = 0;

function ils(value) {
  const amount = Number(value);
  const body = Math.abs(amount).toLocaleString('he-IL', { maximumFractionDigits: 0 });
  return '₪' + body;
}

function addDays(iso, days) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function lastDayOfNextMonth() {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth() + 2, 0)).toISOString().slice(0, 10);
}

function shortDate(iso) {
  const [, month, day] = iso.split('-').map(Number);
  const months = ['ינו', 'פבר', 'מרץ', 'אפר', 'מאי', 'יונ', 'יול', 'אוג', 'ספט', 'אוק', 'נוב', 'דצמ'];
  return day + ' ' + months[month - 1];
}

function extSend(message) {
  return ext.invoke(ext.runtime, 'sendMessage', message).then((response) => response || {});
}

function storageGet(key) {
  return ext.invoke(ext.storage.local, 'get', key).then((stored) => (stored && stored[key]) || '');
}

function storageSet(token) {
  return ext.invoke(ext.storage.local, 'set', { [TOKEN_KEY]: token });
}

function storageRemove(key) {
  return ext.invoke(ext.storage.local, 'remove', key);
}

async function readToken() {
  try {
    const response = await extSend({ type: 'get-token' });
    if (response && response.token) return response.token;
  } catch (err) {
    // The page can still read storage directly.
  }
  if (!ext.storage || !ext.storage.local) return '';
  try {
    return await storageGet(TOKEN_KEY);
  } catch (err) {
    return '';
  }
}

async function saveToken(token) {
  try {
    const response = await extSend({ type: 'set-token', token });
    if (response && response.ok === false) throw new Error(response.error || 'האסימון לא נשמר.');
  } catch (err) {
    const message = err && err.message ? err.message : '';
    if (message === 'האסימון צריך להתחיל ב-riseup_pat_.' || message === 'האסימון לא נשמר.') throw new Error(message);
    if (!ext.storage || !ext.storage.local) throw new Error('האסימון לא נשמר.');
    try {
      await storageSet(token);
    } catch (storeErr) {
      throw new Error('האסימון לא נשמר.');
    }
  }
  const saved = await readToken();
  if (saved !== token) throw new Error('האסימון לא נשמר.');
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

const KNOWN_SCOPES = [
  'budget:read',
  'balances:read',
  'mortgages:read',
  'benchmarks:read',
  'savings-investments:read',
  'loans:read'
];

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

function isAuthError(err) {
  return /401|403|rejected|נדחה|הרשאה|not stored/i.test(err.message || '');
}

function setGuideOpen(open) {
  const guide = document.getElementById('guide');
  if (guide) guide.open = open;
}

function setGateMessage(text, ok) {
  gateError.textContent = text || '';
  gateError.classList.toggle('ok', !!ok);
}

async function refreshSavedHint() {
  const hint = document.getElementById('token-saved');
  if (!hint) return;
  let saved = '';
  try { saved = await readToken(); } catch (err) { saved = ''; }
  hint.textContent = saved
    ? 'האסימון שמור במכשיר הזה. השדה נשאר ריק כדי לא להציג אותו.'
    : '';
}

function setTokenButtonsDisabled(disabled) {
  ['test-token', 'save-token', 'clear-token-gate', 'clear-token'].forEach(id => {
    const node = document.getElementById(id);
    if (node) node.disabled = disabled;
  });
}

async function apiGet(token, path) {
  if (typeof token !== 'string' || !token.startsWith('riseup_pat_')) {
    throw new Error('האסימון צריך להתחיל ב-riseup_pat_.');
  }
  const url = new URL(path, API_ORIGIN);
  if (url.origin !== API_ORIGIN) throw new Error('הקריאה נעצרה.');
  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json'
      }
    });
  } catch (err) {
    throw new Error('לא הצלחנו להגיע ל-RiseUp.');
  }
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (err) { body = null; }
  if (response.status === 403) {
    const detail = scopeDetail(body);
    const head = detail ? 'לאסימון' + detail : 'לאסימון חסרה הרשאה.';
    throw new Error(head + ' יוצרים אסימון חדש ובוחרים יתרות בנק (balances:read) ותקציב (budget:read).');
  }
  if (response.status === 429) {
    const wait = body && Number.isFinite(Number(body.retryAfterSeconds))
      ? Math.max(0, Math.min(3600, Math.round(Number(body.retryAfterSeconds))))
      : null;
    const delay = wait == null ? 'רגע' : wait + (wait === 1 ? ' שנייה' : ' שניות');
    throw new Error('יותר מדי בקשות. נסו שוב בעוד ' + delay + '.');
  }
  return { status: response.status, body };
}

async function loadForecast(token) {
  let date = lastDayOfNextMonth();
  let future = await apiGet(token, '/api/external/future-balances?futureDateForPrediction=' + date);
  if (future.status === 400) {
    const match = String(future.body && future.body.detail || '').match(/up to (\d{4}-\d{2}-\d{2})/);
    if (!match) throw new Error('התאריך נמצא מחוץ לטווח התחזית.');
    date = match[1];
    future = await apiGet(token, '/api/external/future-balances?futureDateForPrediction=' + date);
  }
  if (future.status === 401) throw new Error('האסימון נדחה. צריך ליצור אסימון חדש.');
  if (future.status === 403) throw new Error('לאסימון חסרה הרשאת יתרות או הרשאת תקציב.');
  if (future.status !== 200) throw new Error('בקשת התחזית נכשלה.');

  const current = await apiGet(token, '/api/external/balances/current');
  const limits = {};
  for (const row of (current.body && current.body.balances) || []) {
    limits[row.accountNumberHash] = row.overdraftLimit;
  }
  return {
    date,
    accounts: (future.body.accounts || []).map(account => decorate(account, limits[account.accountNumberHash]))
  };
}

function decorate(account, overdraftLimit) {
  const start = String(account.currentBalanceUpdatedAt || '').slice(0, 10);
  const end = account.futureDateForPrediction;
  const byDay = {};

  function add(date, item, kind) {
    if (!date) return;
    const amount = Number(item.amount);
    const delta = item.isIncome ? amount : -amount;
    if (!byDay[date]) byDay[date] = [];
    byDay[date].push({
      name: item.businessName || 'עסקה',
      amount,
      isIncome: !!item.isIncome,
      kind,
      delta
    });
  }

  for (const item of account.transactionsBilledUntilFuturePredictionDate || []) add(item.billingDate, item, 'known');
  for (const item of account.fixedTransactionsPredictedToBeBilledUntilFuturePredictionDate || []) add(item.predictedBillingDate, item, 'fixed');

  const days = [];
  let balance = Number(account.currentBalance);
  if (start && end) {
    for (let date = start; date <= end; date = addDays(date, 1)) {
      const events = byDay[date] || [];
      const delta = events.reduce((sum, event) => sum + event.delta, 0);
      balance = Math.round((balance + delta) * 100) / 100;
      days.push({ date, balance, delta: Math.round(delta * 100) / 100, events });
    }
  }

  let focus = 0;
  days.forEach((day, index) => {
    if (Math.abs(day.delta) > Math.abs(days[focus].delta)) focus = index;
  });

  return {
    id: account.accountNumberHash || account.bankName,
    name: account.accountNickname || account.bankName,
    current: Number(account.currentBalance),
    predicted: Number(account.futurePredictedBalance),
    overdraftLimit: overdraftLimit == null ? null : Number(overdraftLimit),
    labels: days.map(day => day.date),
    amounts: days.map(day => day.balance),
    days,
    focus,
    low: days.length ? Math.min(...days.map(day => day.balance)) : Number(account.currentBalance),
    known: (account.transactionsBilledUntilFuturePredictionDate || []).length,
    fixed: (account.fixedTransactionsPredictedToBeBilledUntilFuturePredictionDate || []).length
  };
}

function selectedAccount() {
  return accounts.find(account => account.id === selectedId) || accounts[0];
}

function showGraph(forecast) {
  accounts = forecast.accounts;
  setGuideOpen(false);
  gate.classList.add('hidden');
  graphCard.classList.remove('hidden');
  range.textContent = 'עד ' + shortDate(forecast.date) + '. רק חיובים ידועים והוצאות קבועות חזויות.';

  accountSelect.innerHTML = '';
  if (!accounts.length) {
    note.textContent = 'אין תחזית לחשבונות. אשראי מתגלגל לא נתמך, או שהיתרה לא עודכנה ביומיים האחרונים.';
    dayPanel.innerHTML = '';
    dayList.innerHTML = '';
    return;
  }

  for (const account of accounts) {
    const option = document.createElement('option');
    option.value = account.id;
    option.textContent = account.name;
    accountSelect.appendChild(option);
  }
  accountSelect.onchange = () => draw(accountSelect.value);
  draw(accounts[0].id);
}

function draw(id) {
  const account = accounts.find(item => item.id === id) || accounts[0];
  selectedId = account.id;
  const change = account.predicted - account.current;
  const endLabel = account.labels.length ? shortDate(account.labels[account.labels.length - 1]) : '';
  stats.innerHTML = [
    stat('עכשיו', account.current, 'balance'),
    stat(endLabel, account.predicted, 'balance'),
    stat('שינוי', change, 'flow')
  ].join('');

  note.replaceChildren();
  note.append(account.low < 0 ? 'היתרה יורדת מתחת לאפס. ' : 'היתרה נשארת מעל אפס. ');
  if (account.overdraftLimit == null) {
    note.append('מסגרת האשראי לא ידועה. ');
  } else {
    note.append('מסגרת ');
    note.append(amountNode(account.overdraftLimit, 'balance'));
    note.append('. ');
  }
  note.append('הוצאות משתנות שעוד לא קרו לא נכללות.');

  txSummary.textContent = 'עסקאות';
  renderTransactionList(account);

  const hasNegative = account.amounts.some(amount => amount < 0);
  const dataset = {
    data: account.amounts,
    borderColor: '#00c070',
    backgroundColor: '#e8f4ba',
    stepped: true,
    fill: true,
    pointRadius: 0,
    pointHoverRadius: 4,
    pointHitRadius: 16,
    pointBackgroundColor: '#00c070',
    borderWidth: 2,
    segment: hasNegative ? {
      borderColor: ctx => (ctx.p0.parsed.y < 0 || ctx.p1.parsed.y < 0) ? '#ff653f' : '#00c070',
      backgroundColor: ctx => (ctx.p0.parsed.y < 0 || ctx.p1.parsed.y < 0) ? '#ffceb9' : '#e8f4ba'
    } : undefined
  };

  if (!chart) {
    chart = new Chart(document.getElementById('chart'), {
      type: 'line',
      data: { labels: account.labels, datasets: [dataset] },
      options: chartOptions(),
      plugins: [dayCursor]
    });
  } else {
    chart.data.labels = account.labels;
    chart.data.datasets[0] = dataset;
    chart.update();
  }

  selectDay(account.focus, false);
}

function renderTransactionList(account) {
  dayList.innerHTML = '';
  account.days.forEach((day, index) => {
    if (!day.events.length) return;
    const block = document.createElement('details');
    block.className = 'tx-day';
    block.dataset.index = String(index);
    const summary = document.createElement('summary');
    const dateLabel = document.createElement('span');
    dateLabel.textContent = shortDate(day.date);
    summary.append(dateLabel, amountNode(day.delta, 'flow'));
    block.appendChild(summary);
    block.appendChild(eventList(day.events));
    block.addEventListener('toggle', () => {
      if (block.open) selectDay(index, false);
    });
    summary.addEventListener('click', () => selectDay(index, false));
    dayList.appendChild(block);
  });
}

function eventList(events) {
  const list = document.createElement('ul');
  for (const event of events) {
    const item = document.createElement('li');
    const kind = event.kind === 'fixed' ? 'תחזית קבועה' : 'חיוב ידוע';
    const name = document.createElement('span');
    name.append(document.createTextNode(event.name + ' '));
    const kindLabel = document.createElement('span');
    kindLabel.className = 'tag';
    kindLabel.textContent = kind;
    name.append(kindLabel);
    item.append(name, amountNode(event.isIncome ? event.amount : -event.amount, 'flow'));
    list.appendChild(item);
  }
  return list;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
}

function amountNode(value, kind) {
  const amount = Number(value);
  const body = Math.abs(amount).toLocaleString('he-IL', { maximumFractionDigits: 0 });
  const node = document.createElement('span');
  let tone = '';
  if (kind === 'flow') {
    if (amount > 0) tone = ' up';
    else if (amount < 0) tone = ' down';
  } else if (amount < 0) {
    tone = ' down';
  }
  node.className = 'amount' + tone;
  node.dir = 'ltr';
  node.textContent = '₪' + body;
  return node;
}

function selectDay(index, openList) {
  const account = selectedAccount();
  if (!account || !account.days.length) return;
  const next = Math.max(0, Math.min(account.days.length - 1, index));
  const changed = next !== dayIndex || !chart || chart.$dayIndex !== next;
  dayIndex = next;
  if (changed && chart && !chart.$placing) {
    chart.$dayIndex = dayIndex;
    chart.$placing = true;
    chart.draw();
    chart.$placing = false;
  }
  if (changed) renderDayPanel(account.days[dayIndex]);
  highlightList(openList);
}

function renderDayPanel(day) {
  if (!day) {
    dayPanel.innerHTML = '';
    return;
  }
  const heading = document.createElement('h3');
  heading.append(shortDate(day.date) + ' · ', amountNode(day.balance, 'balance'));
  dayPanel.replaceChildren(heading);
  if (!day.events.length) {
    const empty = document.createElement('p');
    empty.className = 'tag';
    empty.textContent = 'אין חיובים. היתרה נשארת.';
    dayPanel.appendChild(empty);
    return;
  }
  dayPanel.appendChild(eventList(day.events));
}

function highlightList(openList) {
  const rows = dayList.querySelectorAll('.tx-day');
  rows.forEach(row => {
    const active = Number(row.dataset.index) === dayIndex;
    row.classList.toggle('is-active', active);
    if (active && openList) {
      txList.open = true;
      row.open = true;
      row.scrollIntoView({ block: 'nearest' });
    }
  });
}

const dayCursor = {
  id: 'dayCursor',
  afterDraw(instance) {
    const index = instance.$dayIndex;
    const scale = instance.scales.x;
    if (index == null || !scale) return;
    const x = scale.getPixelForValue(index);
    const area = instance.chartArea;
    const ctx = instance.ctx;
    ctx.save();
    ctx.strokeStyle = '#5d7afd';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, area.top);
    ctx.lineTo(x, area.bottom);
    ctx.stroke();
    ctx.restore();
  }
};

function chartOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    onHover(event, elements) {
      if (!elements.length) return;
      selectDay(elements[0].index, false);
    },
    onClick(event, elements, instance) {
      const hits = elements.length
        ? elements
        : instance.getElementsAtEventForMode(event, 'index', { intersect: false }, false);
      if (!hits.length) return;
      selectDay(hits[0].index, true);
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: '#8e8c8c',
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 8,
          font: { family: '"Arial Hebrew", Arial, sans-serif', size: 16 },
          callback: function(value) {
            return shortDate(this.getLabelForValue(value));
          }
        }
      },
      y: {
        grid: { color: '#e8e6e3', drawTicks: false },
        border: { display: false },
        ticks: {
          color: context => (context.tick && context.tick.value < 0) ? '#ff653f' : '#8e8c8c',
          font: { family: '"Arial Hebrew", Arial, sans-serif', size: 16 },
          callback: value => ils(value)
        }
      }
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#fff',
        titleColor: '#8e8c8c',
        bodyColor: '#202125',
        borderColor: '#e8e6e3',
        borderWidth: 1,
        cornerRadius: 10,
        displayColors: false,
        callbacks: {
          title: items => shortDate(items[0].label),
          label: item => ils(item.parsed.y)
        }
      }
    }
  };
}

function stat(label, value, kind) {
  const block = document.createElement('div');
  block.className = 'stat';
  const caption = document.createElement('span');
  caption.textContent = label;
  block.append(caption, amountNode(value, kind));
  return block.outerHTML;
}

const loading = document.getElementById('loading');
const loadingText = document.getElementById('loading-text');

function showLoading(text) {
  loadingText.textContent = text || 'טוען את התחזית…';
  loading.classList.remove('hidden');
}

function hideLoading() {
  loading.classList.add('hidden');
}

function paint() {
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

async function start(token) {
  setGateMessage('', false);
  const forecast = await loadForecast(token);
  showGraph(forecast);
}

async function tokenFromFieldOrStorage() {
  const typed = normalizeToken(tokenInput.value);
  if (typed) return { token: typed, source: 'field' };
  const stored = await readToken();
  if (stored) return { token: stored, source: 'stored' };
  return { token: '', source: '' };
}

async function clearToken() {
  try {
    const response = await extSend({ type: 'clear-token' });
    if (response && response.ok === false) throw new Error(response.error || 'האסימון לא נמחק.');
  } catch (err) {
    if (!ext.storage || !ext.storage.local) throw new Error('האסימון לא נמחק.');
    await storageRemove(TOKEN_KEY);
  }
  if (chart) {
    chart.destroy();
    chart = null;
  }
  accounts = [];
  tokenInput.value = '';
  graphCard.classList.add('hidden');
  gate.classList.remove('hidden');
  setGuideOpen(true);
  setGateMessage('האסימון נמחק.', false);
  await refreshSavedHint();
}

function showAuthGate(message) {
  setGuideOpen(true);
  gate.classList.remove('hidden');
  graphCard.classList.add('hidden');
  setGateMessage(message || '', false);
}

tokenForm.addEventListener('submit', (event) => {
  event.preventDefault();
  document.getElementById('save-token').click();
});

document.getElementById('test-token').addEventListener('click', async () => {
  setGateMessage('', false);
  let picked;
  try {
    picked = await tokenFromFieldOrStorage();
  } catch (err) {
    setGateMessage(err.message || 'הבדיקה נכשלה.', false);
    return;
  }
  if (!picked.token.startsWith('riseup_pat_')) {
    setGateMessage('האסימון צריך להתחיל ב-riseup_pat_.', false);
    return;
  }
  setTokenButtonsDisabled(true);
  showLoading('בודק את האסימון…');
  await paint();
  try {
    const result = await apiGet(picked.token, '/api/external/balances/current');
    if (result.status === 401) throw new Error('האסימון נדחה. צריך ליצור אסימון חדש.');
    if (result.status !== 200) throw new Error('הבדיקה נכשלה.');
    setGateMessage(picked.source === 'stored'
      ? 'האסימון השמור תקין לקריאת יתרות. הבדיקה לא מציגה אותן.'
      : 'האסימון תקין לקריאת יתרות. הוא עדיין לא נשמר. צריך ללחוץ על שמירה. הבדיקה לא מציגה את היתרות.', true);
  } catch (err) {
    setGateMessage(err.message || 'הבדיקה נכשלה.', false);
  } finally {
    hideLoading();
    setTokenButtonsDisabled(false);
  }
});

document.getElementById('save-token').addEventListener('click', async () => {
  const token = normalizeToken(tokenInput.value);
  if (!token.startsWith('riseup_pat_')) {
    setGateMessage('האסימון צריך להתחיל ב-riseup_pat_.', false);
    return;
  }
  setTokenButtonsDisabled(true);
  showLoading('שומר את האסימון…');
  await paint();
  try {
    await saveToken(token);
    tokenInput.value = '';
    showLoading('האסימון נשמר. טוען את התחזית…');
    await paint();
    await start(token);
    await refreshSavedHint();
  } catch (err) {
    setGateMessage(err.message || 'האסימון לא נשמר.', false);
  } finally {
    hideLoading();
    setTokenButtonsDisabled(false);
  }
});

function onClearClick() {
  setTokenButtonsDisabled(true);
  clearToken().catch(err => {
    setGateMessage(err.message || 'האסימון לא נמחק.', false);
  }).finally(() => {
    setTokenButtonsDisabled(false);
  });
}

document.getElementById('clear-token').addEventListener('click', onClearClick);
document.getElementById('clear-token-gate').addEventListener('click', onClearClick);

readToken().then(async token => {
  await refreshSavedHint();
  if (!token) return;
  gate.classList.add('hidden');
  showLoading('טוען את התחזית…');
  await paint();
  try {
    await start(token);
  } catch (err) {
    if (isAuthError(err)) {
      showAuthGate(err.message);
      return;
    }
    graphCard.classList.remove('hidden');
    note.textContent = err.message || 'לא הצלחנו לטעון את התחזית.';
  } finally {
    hideLoading();
  }
}).catch(err => {
  setGateMessage(err.message || 'לא הצלחנו לקרוא את האסימון השמור.', false);
});
