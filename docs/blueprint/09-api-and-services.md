# 9. API and service architecture

**Status:** proposed. Database functions listed under "Defined" are in [schema.sql](schema.sql).

There is no public REST API. The browser calls Server Actions; Server Actions call database functions with the user's token. Because Supabase exposes the database API to any signed-in user, **every function must be safe when called directly**, without our interface.

## Database functions

| Function | Does | Safe to retry through | State |
|---|---|---|---|
| `create_account(p)` | Account, debt details, opening balance | client-made `id` | Defined |
| `archive_account(id)` | Archives at zero balance | naturally | Defined |
| `record_transaction(p)` | Every kind except opening balance and reversal | `client_ref` | Defined |
| `reverse_transaction(id, reason, client_ref)` | Undo | `client_ref` | Defined |
| `correct_transaction(id, p, reason, reversal_ref)` | Reverse and replace; carries receipts and bill link | see note | Defined |
| `allocate_to_goal(goal, account, amount, client_ref)` | Earmark (positive) or release (negative) | `client_ref` | Defined |
| `settle_occurrence(id, p)`, `skip_occurrence(id)` | Mark a bill paid or skipped | status | Defined |
| `set_base_currency(code)` | Before the first transaction only | naturally | Defined |
| `period_summary`, `spending_by_category`, `net_worth` | Read figures | – | Defined |
| `check_rate_limit(action)`, `log_security_event(action)` | Limits and logs work done outside the database | – | Defined |
| `purge_user(user)` | Service role only | – | Defined |
| `app.run_daily()` | Create occurrences 35 days ahead, post automatic ones, write notices, clear old rate-limit rows | unique keys | Phase 3 |

**Note on corrections:** retrying `correct_transaction` with the same two references returns the same replacement, because both inner steps recognise their reference.

## `record_transaction` payload

Money is text in minor units.

| Field | Needed for | Meaning |
|---|---|---|
| `client_ref`, `kind`, `occurred_on`, `account_id`, `amount_minor` | All | `account_id` is the source for transfers, savings and debts |
| `lines[] {category_id, amount_minor}` | Income, expense, refund | 1 to 20, adding up to the amount |
| `to_account_id` | Transfer, savings, debt | Destination |
| `to_amount_minor` | Different currencies | Amount received |
| `fee_minor`, `fee_category_id` | Optional on the same | Fee or loan interest, on top of the amount |
| `rate` | Foreign currency where neither side is the main currency, or a single-account entry | Main-currency units per 1 unit |
| `refund_of` | Refund | The expense |
| `goal_id` | Savings | The goal |
| `direction` | Adjustment | `increase` or `decrease` |
| `payee`, `note`, `external_ref`, `source` | Optional | Description |

```json
{ "client_ref": "7c1e…", "kind": "transfer", "occurred_on": "2026-12-31",
  "account_id": "…momo", "to_account_id": "…gcb",
  "amount_minor": "50000", "fee_minor": "500", "fee_category_id": "…fees" }
```

## Server Actions

Every action returns one shape and never throws to the browser:

```ts
type Result<T> =
  | { ok: true; data: T; warnings?: Warning[] }
  | { ok: false; code: ErrorCode; message: string; fields?: Record<string, string> };
```

Order: session → rate limit → Zod → function → map error → revalidate.

| Database code | Result code | User sees |
|---|---|---|
| `42501` | `NOT_ALLOWED` | Sign in again |
| `P0002` | `NOT_FOUND` | This item no longer exists |
| `22023` | `INVALID` | The specific rule, in plain words |
| `23505` | `CONFLICT` | Already saved or name in use |
| `23514` | `INVALID` | Check the details |
| `54000` | `TOO_MANY` | Wait a minute and try again |
| Anything else | `UNEXPECTED` | Something went wrong, with a reference number |

In phase 1, give each `22023` rule a stable identifier in the error `HINT`, so messages are translated from an identifier and not from English text.

## Warnings

Non-blocking, returned with a success or before saving: possible duplicate, balance below zero, goal earmarks above balance, budget exceeded.

## Reads

Typed functions in `modules/*/queries.ts`. Lists use keyset pagination on `(occurred_on, recorded_at, id)`, 50 at a time. Every money column is cast to text in the select and parsed to `Minor` in one place.

## HTTP routes

| Route | Auth | Purpose |
|---|---|---|
| `GET /auth/confirm` | None; shows a button that uses the one-time token | Email confirmation and reset |
| `GET /reports/transactions.csv` | Session | Streamed CSV |
| `GET /settings/export` | Fresh session | ZIP export |
| `POST` or `GET /api/maintenance` | Secret header | Purge due accounts, sweep orphan files |

## Typed-sentence parser (phase 5)

`parse(text, context) → Draft`: a pure function returning amount, kind, account, category, date, payee, reference and a confidence for each. No network and no writes. A language model, if approved, sits behind the same interface.
