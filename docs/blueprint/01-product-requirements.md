# 1. Product requirements

**Status:** approved on 31 December 2026. Only phase 0 is built; see [12-roadmap.md](12-roadmap.md).

## Problem

People in Ghana keep money in several places at once: cash, one or more MoMo wallets, a bank account, a susu collector, loans to and from family. No single place shows the total, and most trackers count a MoMo-to-bank move as spending. The result is a number people do not trust.

## Product

Clarivo is a personal ledger. The user records what happened; Clarivo answers four questions correctly:

1. How much do I have, and how much of it is free to spend?
2. Where did my money go?
3. Am I better or worse off than last month?
4. What is coming that I need to be ready for?

## Users

| User | Situation | Needs most |
|---|---|---|
| Salaried worker, Accra | Paid monthly into a bank, spends by MoMo and cash | Fast entry, budgets, bills |
| Trader or freelancer | Irregular income, mixes wallets | Cash flow, runway, debts owed to them |
| Student | Small amounts, support from family | Simple entry on a cheap phone and slow data |
| Ghanaian abroad | Earns in GBP, USD or EUR, sends money home | Several currencies, correct transfers |

## Principles

- **Correct before clever.** Every figure can be opened to show the transactions behind it.
- **Ten-second entry.** Recording a purchase takes under ten seconds on a phone.
- **History is kept.** Mistakes are corrected, never erased.
- **Private by default.** No ads, no sale of data, no third-party analytics on financial screens.

## Scope

| MVP (phases 0 to 2) | After MVP (phases 3 to 5) | Not planned |
|---|---|---|
| Sign-up, sign-in, optional authenticator app | Savings goals | Moving real money |
| Accounts: cash, MoMo, bank, savings, susu, card | Debts and loans | Holding customer funds |
| Income, expenses, split expenses, refunds | Bills, recurring items, reminders | Investment or credit advice |
| Transfers with fees | Receipts and attachments | Storing PINs, passwords or full account numbers |
| Corrections and full history | Trends, insights, financial runway | Shared or business accounts (a separate product decision) |
| Categories and subcategories | PDF reports | |
| Dashboard | Typed-sentence and MoMo-message entry | |
| Monthly budgets | Several currencies in the interface | |
| CSV export, full data export, account deletion | Light theme, email reminders, installable app | |

The database supports the "after MVP" items from day one, so none of them forces a ledger migration.

## Success measures

These need real users. Targets are proposals for the product owner.

| Measure | Target |
|---|---|
| New users who add an account and one transaction in their first session | 60% |
| Median time to save an expense | Under 10 seconds |
| Users still recording in week 4 | 30% |
| Ledger transactions that do not balance | 0, always |
| Users who reconcile an account and find a difference caused by Clarivo | 0 |

Measured from our own database in aggregate, with no third-party tracker.
