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
    container.style.cssText = 'margin: 20px; padding: 16px; background: #fff; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.12); font-family: system-ui, sans-serif;';

    const title = document.createElement('h2');
    title.textContent = 'Cashflow Prediction';
    title.style.cssText = 'margin: 0 0 16px; font-size: 18px; color: #333;';
    container.appendChild(title);

    const tabsContainer = document.createElement('div');
    tabsContainer.style.cssText = 'display: flex; gap: 4px; margin-bottom: 16px; flex-wrap: wrap;';

    const chartsContainer = document.createElement('div');
    chartsContainer.style.cssText = 'position: relative; height: 300px;';

    const tabButtons = [];

    charts.forEach((chart, idx) => {
      const tabBtn = document.createElement('button');
      tabBtn.textContent = chart.account;
      tabBtn.style.cssText = 'padding: 8px 16px; border: 1px solid #ccc; background: ' + (idx === 0 ? '#e8f0fe' : '#fff') + '; cursor: pointer; border-radius: 4px; font-size: 14px;';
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
        new Chart(canvas, {
          type: 'line',
          data: {
            labels: chart.dates,
            datasets: [{
              label: 'Accumulated Amount',
              data: chart.amounts,
              borderColor: '#4285f4',
              backgroundColor: 'rgba(66, 133, 244, 0.1)',
              stepped: true,
              fill: false,
              pointRadius: 5,
              pointBackgroundColor: '#4285f4'
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: { title: { display: true, text: 'Date' } },
              y: { title: { display: true, text: 'Accumulated Amount' } }
            },
            plugins: {
              title: { display: true, text: 'Account: ' + chart.account, font: { size: 16 } },
              legend: { display: false }
            }
          }
        });
      }
    });

    function showTab(idx) {
      tabButtons.forEach((btn, i) => btn.style.background = i === idx ? '#e8f0fe' : '#fff');
      chartsContainer.querySelectorAll('[id^="chart-"]').forEach(el => el.style.display = el.id === 'chart-' + idx ? 'block' : 'none');
    }

    showTab(0);
    container.appendChild(tabsContainer);
    container.appendChild(chartsContainer);

    const target = document.querySelector('.dashboard, main, .content, #root');
    if (target) {
      target.prepend(container);
    } else {
      document.body.prepend(container);
    }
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