import { Chart, registerables } from 'chart.js';
import 'chartjs-adapter-date-fns';

Chart.register(...registerables);

export function renderGraphs(banks, budget, cards) {
  const accounts = banks.concat(cards);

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

  for (const envelope of budget.envelopes) {
    if (['variable', 'fixed', 'variableIncome'].includes(envelope.type)) {
      if (envelope.actuals.length === 0) {
        const amount = envelope.originalAmount;
        const date = new Date(envelope.details.transactionDate);
        const name = envelope.details.businessName;
        const account = envelope.details.sequence[envelope.details.sequence.length - 1].accountNumberPiiValue;
        
        if (!accountBalance[account]) {
          accountBalance[account] = { start_balance: 0, start_date: date, events: {} };
        }
        
        if (date < accountBalance[account].start_date) {
          continue;
        }
        
        const dateKey = date.toISOString().split('T')[0];
        if (!accountBalance[account].events[dateKey]) {
          accountBalance[account].events[dateKey] = [];
        }
        accountBalance[account].events[dateKey].push([amount, name]);
      }
    }
  }

  const accountKeys = Object.keys(accountBalance);
  if (accountKeys.length === 0) {
    return;
  }

  let allDates = [];
  for (const accountData of Object.values(accountBalance)) {
    allDates = allDates.concat(Object.keys(accountData.events));
    allDates.push(accountData.start_date.toISOString().split('T')[0]);
  }
  const minDate = new Date(Math.min(...allDates.map(d => new Date(d))));
  const maxDate = new Date(Math.max(...allDates.map(d => new Date(d))));

  const container = document.createElement('div');
  container.id = 'riseup-graph-container';
  container.style.cssText = 'font-family: system-ui, sans-serif; margin: 20px 0;';

  const tabsContainer = document.createElement('div');
  tabsContainer.style.cssText = 'display: flex; gap: 4px; margin-bottom: 16px; flex-wrap: wrap;';

  const chartsContainer = document.createElement('div');
  chartsContainer.style.cssText = 'position: relative; height: 300px;';

  const tabButtons = [];
  const chartInstances = [];

  accountKeys.forEach((account, idx) => {
    const accountData = accountBalance[account];
    const tabBtn = document.createElement('button');
    tabBtn.textContent = account;
    tabBtn.style.cssText = `
      padding: 8px 16px;
      border: 1px solid #ccc;
      background: ${idx === 0 ? '#e8f0fe' : '#fff'};
      cursor: pointer;
      border-radius: 4px;
      font-size: 14px;
    `;
    tabBtn.dataset.idx = idx;
    tabBtn.addEventListener('click', () => showTab(idx));
    tabsContainer.appendChild(tabBtn);
    tabButtons.push(tabBtn);

    const chartWrapper = document.createElement('div');
    chartWrapper.style.cssText = 'display: none;';
    chartWrapper.dataset.idx = idx;
    
    const canvas = document.createElement('canvas');
    chartWrapper.appendChild(canvas);
    chartsContainer.appendChild(chartWrapper);

    const eventDates = Object.keys(accountData.events).sort();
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

    const chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: datesToPlot,
        datasets: [{
          label: 'Accumulated Amount',
          data: amountsToPlot,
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
          x: {
            type: 'time',
            time: {
              unit: 'day',
              min: minDate,
              max: maxDate
            },
            title: { display: true, text: 'Date' }
          },
          y: {
            title: { display: true, text: 'Accumulated Amount' }
          }
        },
        plugins: {
          title: {
            display: true,
            text: `Account: ${account}`,
            font: { size: 16 }
          },
          legend: { display: false }
        }
      }
    });
    chartInstances.push(chart);
  });

  function showTab(idx) {
    tabButtons.forEach((btn, i) => {
      btn.style.background = i === idx ? '#e8f0fe' : '#fff';
    });
    chartsContainer.querySelectorAll('[data-idx]').forEach(el => {
      el.style.display = el.dataset.idx === String(idx) ? 'block' : 'none';
    });
  }

  showTab(0);

  container.appendChild(tabsContainer);
  container.appendChild(chartsContainer);

  return container;
}