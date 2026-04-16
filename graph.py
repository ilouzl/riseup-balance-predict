import json
from datetime import datetime, timedelta

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

# https://input.riseup.co.il/api/current-balance
with open("bank.json", "r") as f:
    banks = json.load(f)

# https://input.riseup.co.il/api/budget/current
with open("budget.json", "r") as f:
    budget = json.load(f)

# https://input.riseup.co.il/api/current-credit-card-debt
with open("cards.json", "r") as f:
    cards = json.load(f)

accounts = banks + cards

account_balance = {}

for account in banks:
    date = datetime.fromisoformat(account['lastUpdated']).date()
    amount = account["balance"]
    name = "balance"
    account_balance[account["accountNumberPiiValue"]] = {"start_balance": amount, "start_date": date, "events": {}}

for account in cards:
    date = datetime.fromisoformat(account['lastUpdated']).date()
    amount = account["amount"]
    name = "balance"
    account_balance[account["accountNumberPiiValue"]] = {"start_balance": amount, "start_date": date, "events": {}}

for envelope in budget["envelopes"]:
    if envelope['type'] in ['variable', 'fixed', 'variableIncome']:
        if len(envelope['actuals']) == 0:
            amount = envelope['originalAmount']
            date = datetime.fromisoformat(envelope['details']['transactionDate']).date()
            name = envelope['details']['businessName']
            account = envelope['details']['sequence'][-1]['accountNumberPiiValue']
            if account not in account_balance:
                account_balance[account] = {"start_balance": 0, "start_date": date, "events": {}}
            if date < account_balance[account]['start_date']:
                continue
            if date not in account_balance[account]['events']:
                account_balance[account]['events'][date] = []
            account_balance[account]['events'][date].append([amount, name])


accounts = list(account_balance.keys())
n_accounts = len(accounts)

# Determine subplot grid size (rows, cols)
n_cols = 1
n_rows = n_accounts

fig, axes = plt.subplots(n_rows, n_cols, figsize=(6 * n_cols, 4 * n_rows), squeeze=False)

# 1. Find global min/max date (across all accounts)
all_dates = []
for account_data in account_balance.values():
    all_dates.extend(account_data['events'].keys())
    all_dates.append(account_data['start_date'])
min_date = min(all_dates)
max_date = max(all_dates)

# 2. Create the complete date range (as datetime.date objects)
date_range = [min_date + timedelta(days=i) for i in range((max_date - min_date).days + 1)]

for idx, (account, account_data) in enumerate(account_balance.items()):
    row = idx // n_cols
    col = idx % n_cols
    ax = axes[row][col]

    # Get all relevant dates for this account, ensure start_date is included
    account_data['total_per_date'] = {}
    event_dates = sorted(account_data['events'].keys())
    for date in event_dates:
        account_data['total_per_date'][date] = sum([event[0] for event in account_data['events'][date]])

    amount_per_date = {account_data['start_date']: account_data['start_balance']}
    aggregated_amount = account_data['start_balance']
    for date in event_dates:
        aggregated_amount -= account_data['total_per_date'][date]
        amount_per_date[date] = aggregated_amount

    dates_to_plot = list(amount_per_date.keys())
    amounts_to_plot = list(amount_per_date.values())

    # Step plot: x as date_range, y as amounts_over_range
    ax.step(dates_to_plot, amounts_to_plot, where='post')
    ax.scatter(dates_to_plot, amounts_to_plot, marker='*', color=ax.lines[-1].get_color(), zorder=10)
    ax.set_title(f"Account: {account}")
    ax.set_xlabel("Date")
    ax.set_ylabel("Accumulated Amount")
    ax.grid(True)
    # Make x-tick for every day
    ax.set_xticks(date_range)
    ax.set_xticklabels([d.strftime("%m-%d") for d in date_range], rotation=90)
    # Set consistent x-axis across plots
    ax.set_xlim([min_date, max_date])

# Hide any unused subplots
for idx in range(len(account_balance), n_rows * n_cols):
    row = idx // n_cols
    col = idx % n_cols
    axes[row][col].axis('off')

plt.tight_layout()
plt.suptitle("Accumulated Amount over Time by Account", fontsize=16, y=1.02)
plt.savefig("accumulated_all_accounts_subplots.png", bbox_inches='tight')
plt.close()
