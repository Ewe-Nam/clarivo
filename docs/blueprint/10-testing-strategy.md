# 10. Testing strategy

**Status:** phase 0 tests are written and pass locally and in CI. Later phases are planned.

## Running now

| Suite | Tests | Runs on |
|---|---|---|
| Money, dates, sign-in replies and local stack safety | 71 | Node |
| Database: ledger, access, simultaneous saves, reference data | 61 | Postgres 17 without Docker, with stand-ins for Supabase's `auth` schema |
| Browser: sign-in journeys, accessibility, headers, page weight | 20 | Edge, with a stand-in for Supabase Auth on that same Postgres |

The database suite was also run against broken copies: with the locks removed, 4 concurrency tests failed; with the access rules broken, 28 failed. With the open-session rule removed, 2 failed. So it does catch those faults.

CI (`.github/workflows/ci.yml`) runs the database and browser suites on the real Supabase stack: Postgres 17, Auth, Data API and a test mailbox. The first run passed on 31 December 2026.

**Not run yet:** anything on a hosted project or preview. Component tests, Lighthouse and a manual screen-reader pass are not done.

## Earlier: design check of the schema

[schema.sql](schema.sql) was loaded into an embedded Postgres (PGlite) with stand-ins for Supabase's `auth` schema and roles. **77 of 77 checks passed.** They cover every transaction kind, corrections, retries, currency rounding, isolation between two users, the second-factor rule, tampering, and deletion.

The check found three faults in the first draft, now fixed:

1. The credit-limit rule rejected every account that was not a credit card.
2. A loan's disbursement could be reversed after repayments, leaving an impossible balance.
3. A valid correction to a savings contribution could be refused halfway through.

**What it does not prove:** the engine was Postgres 19 and Supabase runs 17; concurrency was not tested, because the embedded engine has one connection; Supabase's own Auth, Storage and API were not involved. Phase 0 must repeat it on a real Supabase stack.

Script: [verification/schema.check.mjs](verification/schema.check.mjs). Its cases now live in `tests/db`.

## Layers

| Layer | Tool | Covers |
|---|---|---|
| Money and dates | Vitest with property tests | Parse, format, allocate, schedules, month ends |
| Components | Vitest, Testing Library | Form behaviour, states |
| Database | Vitest against local Supabase in CI | Functions, constraints, RLS, grants |
| Concurrency | Several real connections | Double submit, two repayments, two refunds |
| End to end | Playwright | Main journeys, phone and desktop |
| Accessibility | axe in Playwright, manual screen reader | Every screen |
| Performance | Lighthouse CI, seeded 20,000 transactions | Budgets in document 3 |

## Properties that must always hold

For random sequences of valid operations:

- Every transaction sums to zero in main currency.
- Net worth at booked rates = openings + income − expenses + adjustments.
- A transfer without a fee changes neither income, expenses nor net worth.
- Recording then reversing returns every figure to its earlier value.
- Repeating any call with the same `client_ref` changes nothing.
- No goal is below zero; no debt is repaid beyond what was borrowed.

## Isolation suite

Runs on every pull request. It reads the catalogue, so new objects are covered without anyone remembering:

- Every `public` table has RLS on and at least one policy.
- User B gets no rows of user A from any table or view.
- User B cannot pass user A's ids to any function.
- Only functions on an approved list can be run by `authenticated`; none by `anon`.
- No ledger table grants insert or delete.

## End-to-end journeys

1. Sign up, confirm, add an account, record an expense.
2. Transfer with a fee; dashboard totals are right.
3. Correct last month's expense; both months are right.
4. Save on a dropped connection, retry; one transaction exists.
5. Budget reaches 80%, then 100%.
6. Export CSV; totals match the dashboard.
7. Turn on the second factor; an old password-only session is locked out.
8. Delete an account; nothing remains.

## Pipeline

Pull request: lint, types, unit, database, build, bundle size, secret scan, main end-to-end journeys. Before release: full browser matrix, accessibility, performance. Coverage target is 90% of branches in `lib/money` and ledger actions; elsewhere, judgement over a number.

## Local set-up

Without Docker, the embedded engine and the stand-in are used. With it, `npm run test:local` runs the same suites on the real Supabase services, as CI does. See [local development](../local-development.md).
