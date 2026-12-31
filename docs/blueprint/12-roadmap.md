# 12. Phased implementation roadmap

**Status:** phase 0 built, gate open. Phases 1 to 5 not started. Size is relative: S, M, L, XL.

| Phase | Delivers | Size | Hardest part |
|---|---|---|---|
| 0. Foundation | Repository, CI, design tokens, migrations, isolation tests, sign-in | L | Database tests on a real Supabase stack |
| 1. Ledger | Accounts, income, expenses, transfers, categories, history, corrections, refunds | XL | Fast entry form; correction flow |
| 2. MVP | Dashboard, budgets, basic statistics, CSV, settings, export, deletion | L | Every figure traceable; safe deletion |
| 3. Planning | Goals, debts, bills, reminders | L | Scheduler; clear debt screens |
| 4. Insight | Trends, runway, insights, receipts, PDF | M | Honest comparisons; safe uploads |
| 5. Reach | Typed and MoMo-message entry, currencies in the interface, light theme, email, installable app | L | Message formats change without notice |

**The MVP is phases 0 to 2.** Overall complexity: high in the ledger and security, moderate elsewhere.

## Phase gates

A phase ends when its acceptance criteria pass, not when its screens exist.

**Phase 0**
- ◐ Schema applied to a real Supabase stack; design check and isolation suite pass there on Postgres 17. *Passes on plain Postgres 17; the Supabase stack needs CI or Docker.*
- ✔ Concurrency tests pass with several connections.
- ◐ Sign-up, sign-in, reset and second factor work on a preview. *Works locally against a stand-in; there is no preview.*

**Phase 1**
- Criteria for M2 to M6 pass.
- Property tests pass on random sequences.
- An expense takes three actions on a phone.

**Phase 2: MVP release**
- Criteria for M1, M7, M8, M9 (basic), M13 (CSV) and M17 pass.
- Launch checklist in document 11 complete.
- Five to ten people use it for two weeks and reconcile their accounts.

**Phase 3**
- Criteria for M10 to M12 and M14 pass; scheduler proven safe to run twice.

**Phase 4**
- Criteria for M9 (full), M13 (PDF) and M15 pass.

**Phase 5**
- Criteria for M16 pass; currency entry tested with a currency that has no decimals.

## Order inside phase 0

1. Next.js, TypeScript strict, Tailwind, lint, CI.
2. Split `schema.sql` into migrations; generate types.
3. Port the design check into the CI database suite; add concurrency and catalogue tests.
4. `lib/money` with property tests.
5. Tokens and base components.
6. Authentication and app shell.

Versions: use what your recent projects use (Next.js 16, React 19, Tailwind 4, Zod 4, Vitest 5, npm), pinned at the start. Next.js 16 differs from older guides, so read its bundled documentation first, as your existing `AGENTS.md` files say.
