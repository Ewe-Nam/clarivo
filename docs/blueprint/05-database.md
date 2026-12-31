# 5. Database architecture

**Status:** built as migrations in `supabase/migrations/`, which are the source of truth. They pass on a plain Postgres 17 and on the real Supabase stack in CI. They have **not** been applied to any hosted Supabase project. [schema.sql](schema.sql) is the approved design they came from; the open-session rule below is newer than it.

## Relationships

```mermaid
erDiagram
  PROFILES ||--o{ ACCOUNTS : owns
  PROFILES ||--o{ CATEGORIES : owns
  PROFILES ||--o{ TRANSACTIONS : records
  TRANSACTIONS ||--|{ POSTINGS : "two or more"
  ACCOUNTS ||--o{ POSTINGS : "money side"
  CATEGORIES ||--o{ POSTINGS : "meaning side"
  CATEGORIES ||--o{ CATEGORIES : parent
  TRANSACTIONS ||--o| TRANSACTIONS : "reverses / corrects"
  TRANSACTIONS ||--o{ TRANSACTIONS : "refund of"
  ACCOUNTS ||--o| DEBTS : details
  GOALS ||--o{ GOAL_ALLOCATIONS : holds
  ACCOUNTS ||--o{ GOAL_ALLOCATIONS : "sits in"
  BUDGETS ||--o{ BUDGET_LINES : has
  CATEGORIES ||--o{ BUDGET_LINES : limits
  RECURRING_RULES ||--o{ RECURRING_OCCURRENCES : schedules
  RECURRING_OCCURRENCES |o--o| TRANSACTIONS : "paid by"
  TRANSACTIONS ||--o{ ATTACHMENTS : proves
```

## Tables

| Table | Purpose | Written by |
|---|---|---|
| `currencies` | Code, symbol, decimal places | Migrations |
| `institutions` | Banks and mobile money operators by country | Migrations |
| `category_templates` | Defaults copied to each new user | Migrations |
| `profiles` | One per user: region, main currency, preferences | Trigger, user |
| `accounts` | Places money sits or is owed. Class and liquidity derive from type | Function; user edits labels |
| `categories` | The user's two-level categories | User |
| `transactions` | One financial event, append-only | Functions only |
| `postings` | Signed amounts that make up a transaction, append-only | Functions only |
| `goals` | Savings targets | User |
| `goal_allocations` | Append-only earmarks of money in accounts | Functions only |
| `exchange_rates` | The user's saved rates by date | User |
| `debts` | Counterparty and terms for loan and receivable accounts | Function; user edits terms |
| `budgets`, `budget_lines` | One budget a month with category limits | User |
| `recurring_rules` | Schedules | User |
| `recurring_occurrences` | One row per due date | Scheduler, functions |
| `attachments` | Receipt metadata; files live in Storage | User |
| `notifications` | In-app messages | Server; user marks read |
| `deletion_requests` | Pending account deletion | User |
| `audit_events` | Append-only record of who did what, without amounts | Functions, triggers |
| `app.rate_limits` | Counters for sensitive actions | Server |

20 tables in `public`, 1 in the private `app` schema.

## Integrity

| Risk | Defence |
|---|---|
| Unbalanced transaction | Deferred constraint trigger at commit |
| Adding to an old transaction | Postings must share the database transaction that created their parent |
| Editing history | Triggers block update, delete and truncate; users also lack the grants |
| Pointing at another user's row | Composite foreign keys on `(id, user_id)` |
| Saving twice | `unique (user_id, client_ref)` plus a request hash: same request returns the first result, a different one is refused |
| Two saves racing | One lock per user inside each write function |
| Paying a bill twice | `unique (rule_id, due_on)` and a status check |
| Double-counted budgets | Trigger refuses parent and child together |
| Correction half-done | Reversal and replacement in one function call |

## Security model in the database

- RLS is on for every table. Policy: `user_id = (select auth.uid())`.
- A second, restrictive policy requires a session that is still open, and an `aal2` session if the user has a verified second factor. A Supabase token stays valid for up to an hour after "sign out everywhere"; checking `auth.sessions` closes the data at once.
- Users get column-level update grants, so for example an account's currency cannot be changed even by its owner.
- Ledger functions are `security definer` with an empty `search_path`. They take the user from the session, never from a parameter.
- Read functions and views run as the caller.
- Supabase grants new functions to everyone by default, so the design revokes all and grants by name. A test must fail if a new function appears without a deliberate grant.

## Indexes

Every foreign key a user can grow is indexed, except those to small reference tables (currencies, institutions, templates), which are never deleted from. Feed, account and category queries each have a covering or ordered index. Partial indexes serve unread notifications and due bills.

## Written in later phases

Specified in document 9 and not in `schema.sql`:

- `app.run_daily()`, the scheduler (phase 3).
- Storage policies for the `receipts` bucket (phase 4).

## Migrations

Forward-only numbered files in `supabase/migrations`. `schema.sql` becomes the first migrations in phase 0, split by section. Never edit an applied migration. Destructive changes use expand, migrate, contract. Run the Supabase security and performance advisors after each one.
