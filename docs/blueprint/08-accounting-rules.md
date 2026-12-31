# 8. Financial calculation and accounting rules

**Status:** proposed. The rules marked ✔ were run against [schema.sql](schema.sql) on an embedded Postgres; see [10-testing-strategy.md](10-testing-strategy.md).

## Model

Clarivo uses double entry internally and never shows the user the words debit or credit.

- A **transaction** is one event. It has two or more **postings**.
- A posting names exactly one target: an account, a category, or a system code (`opening`, `adjustment`).
- Amounts are signed whole numbers of minor units. Positive is a debit, negative a credit.
- Each posting has an amount in its own currency and `base_minor`, its value in the user's main currency fixed when recorded.
- `base_minor` sums to zero for every transaction, checked at commit. ✔

So an asset has a positive balance, a debt has a negative one, and **net worth is the plain sum of all account balances**.

## What each kind does

Example amounts in GH₵. "From" and "to" are the user's accounts.

| Kind | Postings | Income | Expense | Net worth |
|---|---|---|---|---|
| Opening balance 1,000 | account +1,000, opening −1,000 | – | – | +1,000 ✔ |
| Income 4,200 | account +4,200, Salary −4,200 | +4,200 | – | +4,200 ✔ |
| Expense 300 | account −300, Groceries +200, Fuel +100 | – | +300 | −300 ✔ |
| Transfer 500, fee 5 | from −505, to +500, Fees +5 | – | +5 | −5 ✔ |
| Savings contribution 600 | from −600, savings +600, plus an earmark | – | – | 0 ✔ |
| Loan received 2,000 | loan −2,000, account +2,000 | – | – | 0 ✔ |
| Loan repaid 500, interest 20 | account −520, loan +500, Interest +20 | – | +20 | −20 ✔ |
| Lender adds interest 30 | loan −30, Interest +30 | – | +30 | −30 ✔ |
| Lend 100 to a friend | account −100, receivable +100 | – | – | 0 ✔ |
| Refund 50 | account +50, Groceries −50 | – | −50 | +50 ✔ |
| Card purchase 80 | card −80, Groceries +80 | – | +80 | −80 ✔ |
| Card payment 80 | bank −80, card +80 (a transfer) | – | – | 0 ✔ |
| Balance adjustment −12 | account −12, adjustment +12 | – | – | −12, shown as "unexplained" |

Adjustments are deliberately kept out of income and expenses. The dashboard shows them on their own line, so an unexplained gap stays visible.

## Corrections

- Postings and transactions are append-only. Not even the table owner can edit an amount. ✔
- **Reverse** adds a transaction with every sign flipped, on the **original date**, so past months are restated. `recorded_at` holds when it was done. ✔
- **Correct** is a reversal and a replacement in one database transaction. The replacement points to the original through `corrects_id`. ✔
- A transaction can be reversed once. ✔ An expense with live refunds must have those reversed first. ✔
- A reversal or correction that would leave a goal below zero, or a debt repaid beyond what was borrowed, is refused. ✔
- Payee and note are descriptions, so they can be edited directly.
- "As it was known on date X" can be answered by filtering on `recorded_at`.

## Balances

| Figure | Definition |
|---|---|
| Account balance | Sum of the account's postings, in its own currency |
| Total balance | Sum of liquid accounts: cash, mobile money, bank current, bank savings |
| Earmarked | Sum of goal allocations on liquid accounts |
| **Free to spend** | Total balance − earmarked |
| Free after bills | Free to spend − unpaid bills due before month end (phase 3, shown separately) |
| Assets / liabilities | Accounts with a positive / negative value |
| **Net worth** | Assets − liabilities, including loans and money owed to the user |

A credit limit is never counted as money. A susu balance counts in net worth but not in free to spend, because it cannot be withdrawn on demand. Unpaid receivables are assets; the interface shows how much of net worth depends on them.

## Analytics formulas

All period figures use `occurred_on` and the main currency.

| Metric | Formula | Edge case |
|---|---|---|
| Income | −Σ postings on income categories | |
| Expenses | Σ postings on expense categories | Net of refunds; a month can be negative |
| Net cash flow | Income − expenses | Not the same as the change in cash |
| Change in cash | Closing − opening liquid balance | Shown with a bridge: net cash flow + borrowing − repayments ± moves to non-liquid accounts ± adjustments + opening balances |
| Savings rate | (Income − expenses) ÷ income | Not available when income ≤ 0; can be negative |
| Spending share | Category ÷ total expenses | Categories with a net refund are listed, not drawn in the chart |
| Month comparison | This month to date vs the same number of days last month | Change in amount always; percentage only if last month's base is above zero |
| Category and income trend | Monthly totals, 3-month average | Needs 3 full months |
| Budget utilisation | Category spending (with children) ÷ limit | |
| Budget pace | Spent ÷ days elapsed × days in month | Not shown before day 7 |
| Recurring expenses | Active recurring expenses, converted to monthly: weekly × 52 ÷ 12, yearly ÷ 12 | Varying amounts use the average of the last 3 paid |
| Net worth | As above, at any date | |
| **Runway (months)** | Free to spend ÷ average monthly expenses over the last 3 full months | Needs 1 full month and says how many it used; "Not available" if expenses ≤ 0 |

Percentages are rounded for display only. Shares in a chart use the largest-remainder method so they total 100%.

## Several currencies

- Amounts stay in their own currency for ever. The main-currency value is fixed at entry from the rate the user confirms.
- A transfer between currencies carries one main-currency value to both sides, so it creates no profit or loss. ✔
- Splits allocate rounding to the last line, so values still sum exactly. ✔
- Net worth revalues foreign balances with the newest saved rate on or before the date. If there is none it uses the booked value and says so. ✔
- The difference between booked and current value is shown as "currency change". It is calculated, never posted, and never counted as income.
- Rounding: half away from zero (Postgres `numeric`), once, at conversion.
- The main currency is fixed after the first transaction. ✔ Changing it later needs a planned rebasing tool and is out of scope.

## Representation

| Layer | Type |
|---|---|
| Postgres | `bigint` minor units; rates `numeric(20,10)` |
| Over the network | Text, by casting in the query (`balance_minor::text`), because JSON numbers lose precision above 2⁵³ |
| TypeScript | A branded `bigint` called `Minor`, always paired with a currency |
| Charts | Converted to `number` for drawing only; labels come from the exact value |

Minor units per currency come from `currencies.exponent` (cedi 2, CFA franc 0). Nothing assumes 100.
