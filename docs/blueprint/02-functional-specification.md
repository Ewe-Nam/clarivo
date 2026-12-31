# 2. Functional specification

**Status:** proposed. Table and function names refer to [schema.sql](schema.sql). Accounting effects are defined once, in [08-accounting-rules.md](08-accounting-rules.md).

## Rules that apply to every module

- **Ownership:** a user sees and changes only their own rows. Enforced by Row Level Security, composite foreign keys and the write functions, not by the interface alone.
- **Validation:** Zod in the server action, then again in the database. The database is the authority.
- **Money input:** parsed from text to whole minor units. More decimals than the currency allows is an error, not a silent rounding. Largest single amount: 10,000,000,000,000 minor units.
- **Dates:** today or earlier in the user's timezone. Future items belong to module 12.
- **Retries:** every create carries a `client_ref` made once when the form opens. Double taps and retries on bad networks save once.
- **States:** each screen defines loading, empty, error and success.

Each module lists its purpose, features, workflow, data, rules and validation, security beyond the common rules, dependencies, and acceptance criteria (AC).

---

## M1. Authentication and profiles · MVP

- **Purpose:** let the right person in, and hold their regional settings.
- **Features:** email and password sign-up with email confirmation, sign-in, reset, sign out everywhere, optional authenticator app (TOTP), optional Google sign-in (decision Q4).
- **Workflow:** sign up → confirm email → choose name, country, main currency → add first account → dashboard.
- **Data:** `auth.users`, `profiles`. A trigger creates the profile and copies the default categories.
- **Rules and validation:** password at least 10 characters. Main currency can change only until the first transaction (`set_base_currency`).
- **Security:** same response whether or not an email exists. Users with a verified second factor must use it in the session, enforced in the database. Changing email or password, disabling the second factor, exporting and deleting need a sign-in within the last 10 minutes.
- **Depends on:** a custom SMTP provider. Supabase's built-in email sends only to the project's own team.
- **AC:**
  1. A new user reaches the dashboard with their own copy of the default categories.
  2. A user with a second factor who has entered only a password can read and write nothing.
  3. The main currency cannot change once a transaction exists.

## M2. Accounts and wallets · MVP

- **Purpose:** represent every place money sits or is owed.
- **Features:** create, rename, reorder, archive; types cash, mobile money, bank current, bank savings, susu, investment, credit card (loan and receivable arrive with M11); Ghanaian institution list; opening balance; balance check ("reconcile").
- **Workflow (reconcile):** open account → "Check balance" → enter the real balance → Clarivo shows the difference → user adds the missing transactions or records an adjustment.
- **Data:** `accounts`, `institutions`, `account_balances`.
- **Rules and validation:** currency and type never change after creation. Name is unique among active accounts. Only the last four digits are stored. An account archives only at zero balance and is never deleted once used. A balance below zero is allowed with a warning, because people often record out of order.
- **Security:** no field accepts a full account number or PIN. Institution names are text; bank logos need permission and are not used.
- **Depends on:** M1.
- **AC:**
  1. An opening balance changes net worth but not income.
  2. An account with money in it cannot be archived.
  3. After a reconcile adjustment the balance equals the figure entered, and the adjustment is labelled as unexplained.

## M3. Income · MVP

- **Purpose:** record money earned or received.
- **Features:** amount, account, category, date, payer, note, reference; split across categories.
- **Workflow:** Add → Income → amount → category → Save, with account and date prefilled.
- **Data:** `transactions`, `postings`.
- **Rules and validation:** only income categories. Money goes into an asset account. Loans, refunds and transfers are never income.
- **Security:** common rules.
- **Depends on:** M2, M6.
- **AC:** 1. Income raises the account, monthly income and net worth by the same amount. 2. Saving twice with one `client_ref` creates one transaction.

## M4. Expenses · MVP

- **Purpose:** record money spent.
- **Features:** as M3, plus up to 20 split lines, refunds linked to the expense, duplicate warning.
- **Workflow (refund):** open expense → Refund → amount (prefilled) → account that received it → Save.
- **Data:** `transactions`, `postings`.
- **Rules and validation:** split lines must equal the total. Spending on a credit card raises what is owed on the day of purchase; paying the card later is a transfer. Refunds cannot exceed the original in any category. A refund reduces expenses in the month it arrives. Warn, do not block, when account, amount and date match an existing entry or the reference already exists.
- **Security:** common rules.
- **Depends on:** M2, M6.
- **AC:** 1. A card purchase followed by a card payment counts as one expense. 2. A refund lowers expenses and never raises income. 3. A refund above the original is rejected.

## M5. Transfers · MVP

- **Purpose:** move money between the user's own accounts without distorting totals.
- **Features:** from, to, amount, optional fee; amount received when currencies differ.
- **Workflow:** Add → Transfer → from → to → amount → fee → Save.
- **Data:** one transaction with both sides and the fee.
- **Rules and validation:** two different accounts. The fee is an expense; the rest is not. Same-currency amounts must match. Loans use M11. Fees are typed by the user; tariffs are not hard-coded because they change.
- **Security:** common rules.
- **Depends on:** M2.
- **AC:** 1. A GH₵500 transfer with a GH₵5 fee adds GH₵5 to expenses and nothing to income. 2. Neither side can be saved without the other.

## M6. Categories · MVP

- **Purpose:** give spending and income a meaning.
- **Features:** defaults for Ghana, add, rename, icon, reorder, archive; two levels.
- **Workflow:** Settings → Categories, or "New category" inside the entry form.
- **Data:** `categories`, `category_templates`.
- **Rules and validation:** a subcategory has its parent's kind. Kind never changes. Used categories are archived, not deleted, and stay visible in history. Recategorising a transaction is a correction (M7 history shows both).
- **Security:** common rules.
- **Depends on:** M1.
- **AC:** 1. A third level is rejected. 2. Archiving hides a category from entry but not from past reports.

## M7. Dashboard and transaction history · MVP

- **Purpose:** show the financial position at once.
- **Features:** total balance, free to spend, this month's income, expenses and net; accounts; recent transactions; budget status; next bills (from phase 3). History has search and filters by account, category, kind, date and amount. Transaction detail offers edit note, correct, reverse, and "View history".
- **Workflow (correct):** open transaction → Correct → change fields → give a reason → review before and after → Save.
- **Data:** `account_balances`, `net_worth`, `period_summary`, `live_transactions`.
- **Rules and validation:** every figure links to its transactions. Hidden amounts stay hidden until revealed. Reversed entries appear only in a transaction's history and under the "Reversed" filter, and never count in totals.
- **Security:** pages are rendered per user and never cached in shared caches.
- **Depends on:** M2 to M6.
- **AC:** 1. Totals equal the sum of the listed transactions. 2. A corrected amount updates its original month. 3. The first view answers "how much do I have" without scrolling on a 360 px phone.

## M8. Budgets · MVP

- **Purpose:** plan spending and warn early.
- **Features:** monthly limits by category, copy last month, progress, pace ("on track to spend…").
- **Workflow:** Budgets → choose categories → set limits → done.
- **Data:** `budgets`, `budget_lines`.
- **Rules and validation:** expense categories only. Budget a parent or its subcategories, not both. A parent includes its subcategories. Transfers, loan principal and savings never use up a budget; refunds give room back.
- **Security:** common rules.
- **Depends on:** M4, M6.
- **AC:** 1. Utilisation equals category spending from M9 for that month. 2. The 80% and 100% notices each appear once per line per month.

## M9. Analytics and insights · basic MVP, full in phase 4

- **Purpose:** explain behaviour with verifiable numbers.
- **Features:** MVP: spending by category, month comparison. Phase 4: trends, net worth over time, recurring costs, runway, written insights.
- **Workflow:** Statistics → choose period → tap a segment → see its transactions.
- **Data:** SQL functions over `postings`. No separate analytics store.
- **Rules and validation:** formulas in document 8. Insights are templates filled by SQL results, each with a link to its records. Comparisons use equal lengths of time and need enough data, or they do not show.
- **Security:** functions run as the caller, so RLS applies.
- **Depends on:** M3 to M5.
- **AC:** 1. Category amounts sum to total expenses. 2. Every insight opens the records it came from. 3. With no income, savings rate shows "Not available", not 0%.

## M10. Savings goals · phase 3

- **Purpose:** set money aside for a purpose.
- **Features:** target, date, progress, suggested monthly amount; save by transfer or by earmarking money already in an account.
- **Workflow:** Goal → Add money → choose "Move from another account" or "Set aside from this account".
- **Data:** `goals`, `goal_allocations`.
- **Rules and validation:** saving is not spending. Earmarked money stays in the balance but leaves "free to spend". Cannot earmark more than the account holds. If later spending drops the account below its earmarks, show it and ask the user to release some. A goal and its account share a currency.
- **Security:** common rules.
- **Depends on:** M2, M5.
- **AC:** 1. A contribution leaves expenses unchanged. 2. Reversing a contribution releases the earmark. 3. A goal can never fall below zero.

## M11. Debts · phase 3

- **Purpose:** track money owed by and to the user.
- **Features:** loans and receivables, counterparty, due date, instalment, interest; outstanding amount and history.
- **Workflow (repay):** Debt → Record payment → principal, interest → account → Save.
- **Data:** `accounts` of type `loan` or `receivable`, `debts`.
- **Rules and validation:** receiving a loan is not income. Principal repaid is not an expense; interest is. Interest added by the lender is an expense charged to the loan account. A repayment cannot exceed what is outstanding. Clarivo does not calculate interest automatically: lenders' methods differ and a guess would corrupt the ledger.
- **Security:** counterparty names are personal data about someone else, so they are never put in logs or notifications.
- **Depends on:** M2, M5.
- **AC:** 1. Borrowing leaves net worth unchanged. 2. Paying GH₵520 with GH₵20 interest adds GH₵20 to expenses. 3. A disbursement cannot be reversed while repayments depend on it.

## M12. Bills and recurring items · phase 3

- **Purpose:** anticipate regular money in and out.
- **Features:** weekly, monthly, yearly schedules; fixed or varying amounts; remind or post automatically; pay, skip, pause.
- **Workflow:** reminder → open bill → confirm amount and date → Paid.
- **Data:** `recurring_rules`, `recurring_occurrences`.
- **Rules and validation:** dates come from the first date, so 31 January gives 28 February then 31 March. One occurrence per rule and date. Automatic posting is off by default and needs a fixed amount. "Paid" records what happened; it does not send money, and the button says "Mark as paid".
- **Security:** the scheduler is not reachable from the browser.
- **Depends on:** M3 to M5, M14.
- **AC:** 1. Running the scheduler twice creates nothing twice. 2. Reversing the payment reopens the bill. 3. A bill cannot be paid twice.

## M13. Reports and exports · CSV MVP, PDF phase 4

- **Purpose:** take records elsewhere.
- **Features:** CSV of transactions for a period, monthly summary, printable PDF, full export (M17).
- **Workflow:** Reports → period → preview → download.
- **Data:** the same functions as the dashboard, so figures cannot disagree.
- **Rules and validation:** state period, currency and time of creation. PDF uses the browser's print function, so no paid service.
- **Security:** cells starting with `=`, `+`, `-`, `@`, tab or carriage return are escaped to stop spreadsheet formula injection; numeric columns stay numeric. Files stream to the user and are not stored. Exports are audited and rate limited.
- **Depends on:** M7, M9.
- **AC:** 1. Report totals equal the dashboard for the same period. 2. A payee named `=1+1` opens as text.

## M14. Notifications · phase 3

- **Purpose:** say what needs attention, and nothing else.
- **Features:** in-app list, preferences by type; email later.
- **Workflow:** bell → item → the related record.
- **Data:** `notifications`, `profiles.notification_prefs`.
- **Rules and validation:** a `dedupe_key` prevents repeats. Security notices cannot be turned off.
- **Security:** written only by the server. Links are internal paths only. No amounts in email subjects or push text.
- **Depends on:** M8, M10, M12.
- **AC:** 1. One bill gives one due notice. 2. A disabled type creates no rows.

## M15. Receipts · phase 4

- **Purpose:** keep proof.
- **Features:** photo or PDF, up to 5 per transaction, 5 MB each, 100 MB per user; preview; delete.
- **Workflow:** entry form → Add receipt → image shrinks on the phone → upload → attach on save.
- **Data:** `attachments`, private bucket `receipts`.
- **Rules and validation:** JPEG, PNG, WebP or PDF, checked by file content, not name. Images are re-encoded on the device, which removes location data. A correction carries its receipts to the replacement. Unattached files are swept after 24 hours.
- **Security:** path starts with the user's id; storage policies check it. Links are signed for 60 seconds. PDFs download, never render inside the app's origin.
- **Depends on:** M4.
- **AC:** 1. Another user's path returns nothing. 2. A renamed `.html` file is rejected. 3. Stored photos have no location data.

## M16. Typed-sentence entry · phase 5

- **Purpose:** enter by typing "50 trotro momo yesterday" or pasting a MoMo message.
- **Features:** draft from a sentence; draft from a pasted MTN, Telecel or AT message, including fee and transaction ID.
- **Workflow:** type or paste → draft appears in the normal form → user checks → Save.
- **Data:** none stored. The original text is discarded; `source` records how the entry began.
- **Rules and validation:** a parser written by us, with fixed rules, runs first and needs no paid service. A language model is optional and later (Q6). Either way the output is only a draft: it must pass normal validation, unknown fields stay blank, and nothing saves without the user.
- **Security:** text is data, never instructions. If a model is added: explicit opt-in, names and phone numbers removed first, a provider that does not train on the data, no database access, daily cap.
- **Depends on:** M3 to M5.
- **AC:** 1. A labelled set of at least 200 sentences and messages reaches 95% correct amounts, and a missing amount is left blank, never guessed. 2. The same MoMo transaction ID triggers the duplicate warning.

## M17. Settings and privacy · MVP

- **Purpose:** control over the app and the data.
- **Features:** region, currency, timezone, theme, notification choices, active sessions, hide amounts, activity log, full export, account deletion.
- **Workflow (delete):** Settings → Delete account → offer export → sign in again → type DELETE → 7-day wait → purge. Can be cancelled during the wait.
- **Data:** `profiles`, `audit_events`, `deletion_requests`.
- **Rules and validation:** the full export is a ZIP with JSON of every table and the receipts.
- **Security:** the wait cannot be shortened from the browser. Purge removes files, then rows, then the sign-in.
- **Depends on:** all.
- **AC:** 1. After purge no row or file remains for the user. 2. The export contains every user-owned table. 3. Cancelling in time leaves everything intact.
