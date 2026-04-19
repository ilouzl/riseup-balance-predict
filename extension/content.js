/**
 * Riseup Cashflow Graph Extension
 * 
 * Riseup SPA Architecture Notes:
 * - Riseup is a client-side SPA (React/Vue) that renders into #app
 * - Initial HTML is empty: <div id="app"></div>
 * - Content loads asynchronously after ~2-5 seconds via API calls
 * - Main structure: #app > .responsive-page > .page-and-header
 * - Feed containers have classes like: expandable-type-transactions, transactions-list
 * - Use MutationObserver + setTimeout polling to wait for DOM to populate
 * - Inject into responsive-page or transactions container (not body)
 */
(function() {
  const API_BASE = 'https://input.riseup.co.il/api';

  async function fetchWithAuth(endpoint) {
    const response = await fetch(API_BASE + endpoint);
    if (!response.ok) throw new Error(`API error: ${response.status}`);
    return response.json();
  }

  async function loadData() {
    const [banks, budget, cards] = await Promise.all([
      fetchWithAuth('/current-balance'),
      fetchWithAuth('/budget/current'),
      fetchWithAuth('/current-credit-card-debt')
    ]);
    return { banks, budget, cards };
  }

  function processData(banks, budget, cards) {
    const accountBalance = {};

    for (const account of banks) {
      const date = new Date(account.lastUpdated);
      const amount = account.balance;
      accountBalance[account.accountNumberPiiValue] = {
        start_balance: amount,
        start_date: date,
        events: {}
      };
    }

    for (const account of cards) {
      const date = new Date(account.lastUpdated);
      const amount = account.amount;
      accountBalance[account.accountNumberPiiValue] = {
        start_balance: amount,
        start_date: date,
        events: {}
      };
    }

    for (const envelope of budget.envelopes || []) {
      if (['variable', 'fixed', 'variableIncome'].includes(envelope.type)) {
        if (envelope.actuals.length === 0) {
          const amount = envelope.originalAmount;
          const date = new Date(envelope.details.transactionDate);
          const name = envelope.details.businessName;
          const account = envelope.details.sequence[envelope.details.sequence.length - 1].accountNumberPiiValue;

          if (!accountBalance[account]) {
            accountBalance[account] = { start_balance: 0, start_date: date, events: {} };
          }

          if (date < accountBalance[account].start_date) continue;

          const dateKey = date.toISOString().split('T')[0];
          if (!accountBalance[account].events[dateKey]) {
            accountBalance[account].events[dateKey] = [];
          }
          accountBalance[account].events[dateKey].push([amount, name]);
        }
      }
    }

    return accountBalance;
  }

  function buildChartData(accountBalance) {
    const accountKeys = Object.keys(accountBalance);
    if (!accountKeys.length) return null;

    let allDates = [];
    for (const data of Object.values(accountBalance)) {
      allDates = allDates.concat(Object.keys(data.events));
      allDates.push(data.start_date.toISOString().split('T')[0]);
    }
    const minDate = new Date(Math.min(...allDates.map(d => new Date(d))));
    const maxDate = new Date(Math.max(...allDates.map(d => new Date(d))));

    const charts = [];

    accountKeys.forEach(account => {
      const accountData = accountBalance[account];
      const eventDates = Object.keys(accountData.events).sort((a, b) => new Date(a) - new Date(b));

      const totalPerDate = {};
      for (const date of eventDates) {
        totalPerDate[date] = accountData.events[date].reduce((sum, event) => sum + event[0], 0);
      }

      const amountPerDate = {};
      let aggregatedAmount = accountData.start_balance;
      amountPerDate[accountData.start_date.toISOString().split('T')[0]] = aggregatedAmount;

      for (const date of eventDates) {
        aggregatedAmount -= totalPerDate[date];
        amountPerDate[date] = aggregatedAmount;
      }

      const datesToPlot = Object.keys(amountPerDate).sort((a, b) => new Date(a) - new Date(b));
      const amountsToPlot = datesToPlot.map(d => amountPerDate[d]);

      charts.push({ account, dates: datesToPlot, amounts: amountsToPlot, minDate, maxDate });
    });

    return charts;
  }

  function injectGraph(charts) {
    const container = document.createElement('div');
    container.id = 'riseup-cashflow-graph';
    container.className = 'card container-padding card-wrapper';
    container.style.cssText = 'font-family: SimplerPro, system-ui, sans-serif;';

    const content = document.createElement('div');
    content.className = 'content card-body card-padding';

    const header = document.createElement('div');
    header.className = 'container-padding';
    header.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;';
    
    const title = document.createElement('span');
    title.className = 'ri-medium-bold-headline';
    title.style.cssText = 'color: #202125;';
    title.textContent = 'תזר מצב חשבונות';
    header.appendChild(title);
    
    const subtitle = document.createElement('span');
    subtitle.className = 'ri-label';
    subtitle.style.cssText = 'color: #8e8c8c;';
    subtitle.textContent = 'תחזית יתרה';
    header.appendChild(subtitle);
    
    content.appendChild(header);

    const tabsContainer = document.createElement('div');
    tabsContainer.style.cssText = 'display: flex; gap: 4px; margin-bottom: 16px; flex-wrap: wrap;';

    const chartsContainer = document.createElement('div');
    chartsContainer.style.cssText = 'position: relative; height: 250px;';

    const tabButtons = [];
    const chartInstances = [];

    charts.forEach((chart, idx) => {
      const tabBtn = document.createElement('button');
      tabBtn.textContent = chart.account;
      tabBtn.style.cssText = 'padding: 6px 12px; border: 1px solid #e8e6e3; background: ' + (idx === 0 ? '#e8f0fe' : '#fff') + '; cursor: pointer; border-radius: 20px; font-size: 13px; color: #202125;';
      tabBtn.onclick = () => showTab(idx);
      tabsContainer.appendChild(tabBtn);
      tabButtons.push(tabBtn);

      const chartWrapper = document.createElement('div');
      chartWrapper.style.cssText = 'display: none;';
      chartWrapper.id = 'chart-' + idx;

      const canvas = document.createElement('canvas');
      chartWrapper.appendChild(canvas);
      chartsContainer.appendChild(chartWrapper);

      if (typeof Chart !== 'undefined') {
        const chartInstance = new Chart(canvas, {
          type: 'line',
          data: {
            labels: chart.dates,
            datasets: [{
              label: 'Accumulated Amount',
              data: chart.amounts,
              borderColor: '#205441',
              backgroundColor: 'rgba(32, 84, 65, 0.08)',
              stepped: true,
              fill: true,
              pointRadius: 4,
              pointBackgroundColor: '#205441',
              borderWidth: 2
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            scales: {
              x: { 
                title: { display: false },
                grid: { display: false }
              },
              y: { 
                title: { display: false },
                grid: { color: '#f1f0ec' }
              }
            },
            plugins: {
              legend: { display: false }
            }
          }
        });
        chartInstances.push(chartInstance);
      }
    });

    function showTab(idx) {
      tabButtons.forEach((btn, i) => btn.style.background = i === idx ? '#e8f0fe' : '#fff');
      chartsContainer.querySelectorAll('[id^="chart-"]').forEach(el => el.style.display = el.id === 'chart-' + idx ? 'block' : 'none');
    }

    showTab(0);
    content.appendChild(tabsContainer);
    content.appendChild(chartsContainer);
    container.appendChild(content);

    function findAndInjectContainer() {
      const app = document.getElementById('app');
      if (app && app.children.length > 0) {
        const page = app.children[0];
        
        const feedSelectors = [
          '[class*="expandable-type-transactions"]',
          '[class*="transactions"]',
          '[class*="feed"]',
          '[class*="cashflow-app"]'
        ];
        
        for (const sel of feedSelectors) {
          const feed = page.querySelector(sel);
          if (feed) {
            feed.insertBefore(container, feed.firstChild);
            return true;
          }
        }
        
        if (page && page.className && page.className.includes('responsive-page')) {
          page.insertBefore(container, page.firstChild);
          return true;
        }
      }
      return false;
    }

    function tryInjectWithObserver() {
      const injected = findAndInjectContainer();
      if (!injected) {
        const btn = document.createElement('button');
        btn.id = 'riseup-graph-toggle';
        btn.textContent = 'תזר מצב';
        btn.style.cssText = 'position: fixed; bottom: 20px; right: 20px; z-index: 99999; padding: 12px 20px; background: #205441; color: #fff; border: none; border-radius: 25px; cursor: pointer; font-family: SimplerPro, system-ui, sans-serif; font-size: 14px; box-shadow: 0 4px 12px rgba(0,0,0,0.15);';
        
        container.style.display = 'none';
        document.body.appendChild(container);
        document.body.appendChild(btn);
        
        btn.onclick = () => {
          container.style.display = container.style.display !== 'none' ? 'none' : 'block';
        };
      }
    }

const app = document.getElementById('app');
    let checked = false;
    function checkApp() {
      if (!checked && app && app.children.length > 0) {
        checked = true;
        observer.disconnect();
        tryInjectWithObserver();
      }
    }
    
    const observer = new MutationObserver(checkApp);
    observer.observe(app || document.body, { childList: true, subtree: true });
    
    if (document.readyState === 'complete') {
      checkApp();
    } else {
      window.addEventListener('load', checkApp);
    }
    setTimeout(checkApp, 2000);
    setTimeout(checkApp, 5000);
    setTimeout(checkApp, 10000);
  }

  async function init() {
    if (document.getElementById('riseup-cashflow-graph')) return;

    try {
      const { banks, budget, cards } = await loadData();
      const accountBalance = processData(banks, budget, cards);
      const charts = buildChartData(accountBalance);

      if (charts && charts.length > 0) {
        injectGraph(charts);
      }
    } catch (err) {
      console.error('Riseup Graph Error:', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();