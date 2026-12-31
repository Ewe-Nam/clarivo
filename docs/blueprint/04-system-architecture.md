# 4. System architecture

**Status:** approved. Phase 0 parts are built; the rest is planned.

## Shape

One Next.js application and one Supabase project. No separate API server, queue, cache or analytics store.

```mermaid
flowchart LR
  B[Browser] -->|HTTPS, session cookie| N[Next.js on Vercel]
  N -->|user's token, RLS applies| P[(Supabase Postgres)]
  N -->|sign-in, refresh| A[Supabase Auth]
  B -->|signed upload, signed link| S[Supabase Storage]
  C[pg_cron in Postgres] -->|daily: bills, notices| P
  V[Vercel cron, once a day] -->|secret header| J[Maintenance route]
  J -->|service role: purge, orphan files| P
  J --> S
  A -->|SMTP| M[Email provider]
```

## Choices

| Area | Choice | Why | Rejected |
|---|---|---|---|
| Framework | Next.js App Router, React Server Components | Matches the brief and your other projects; little JavaScript on read screens | Separate SPA and API: two things to deploy and secure |
| Reads | Server Components call typed query functions | Data never passes through a public endpoint | Fetching from the browser |
| Writes | Server Actions → Zod → database function | Validation twice, one atomic write path | Several inserts from TypeScript: not atomic through the Supabase client |
| Ledger logic | Postgres functions | Atomicity and invariants hold whatever calls them | Ledger in TypeScript |
| Data access | `supabase-js` with generated types | Keeps the user's token, so RLS always applies | An ORM on a privileged connection: bypasses RLS |
| Schedules | `pg_cron` for data, one daily Vercel cron for file work | Free, and data jobs stay beside the data | A paid job service |
| Rate limits | A Postgres counter plus Supabase Auth's own limits | Serverless functions share no memory; no extra service | Hosted Redis: not needed at this size |
| Charts | Recharts, loaded on demand | In the brief, accessible with work | |
| Components | Our own small set for phase 0; shadcn/ui, restyled, when dialogs and menus are needed | Sign-in needs only fields and buttons, which plain HTML does accessibly | |
| Language model | None in the MVP | Not needed; adds cost and privacy exposure | |

## Code layout

```
src/
  app/
    (public)/            landing, privacy, terms
    (auth)/              sign-in, sign-up, reset, second factor
    (app)/               signed-in shell: dashboard, transactions, accounts,
                         budgets, statistics, goals, debts, bills, reports, settings
    api/maintenance/     daily job, secret header only
  modules/<name>/        actions.ts  queries.ts  schema.ts  components/  *.test.ts
  lib/money/             Minor type, parse, format, allocate
  lib/supabase/          server.ts; admin.ts later (server-only). No browser client: scripts cannot read the session
  lib/dates/  lib/errors/  lib/i18n/
  components/ui/         restyled shadcn/ui
  components/charts/
supabase/migrations/
tests/db/  tests/e2e/
docs/
```

Rules, enforced by lint:

- A module imports another only through its `index.ts`.
- `lib/supabase/admin.ts` starts with `import "server-only"` and may be imported only by `app/api/maintenance` and the account deletion module.
- No arithmetic on money outside `lib/money`.

## A save, step by step

1. The form creates `client_ref` when it opens.
2. The Server Action checks the session and parses the input with Zod.
3. It calls `record_transaction` with the user's own token.
4. The function takes the user from the token, locks, checks, writes, audits. Postgres checks the balance at commit.
5. The action maps any error to a clear message and refreshes the affected screens.
6. On a network failure the form stays filled and retries with the same `client_ref`.

The interface shows "Saving…" and then the confirmed result. Balances are not updated optimistically, because a wrong balance, even briefly, costs trust.

## Caching

Signed-in pages render per request with private, no-store headers. Only reference data and public pages are cached. A shared cache holding one user's money figures is the worst failure this layer could have, so it is ruled out.

## Portability

Avoid Vercel-only storage and APIs. The only Vercel-specific piece is one cron entry. Your existing apps run Next.js on Cloudflare through OpenNext, so that remains a practical fallback.

## Weaknesses found in review, and what was done

| Weakness | Resolution |
|---|---|
| The brief's list of event types mixes accounting effects with user intent | `kind` stores intent; postings store the effect |
| Storing balances invites drift | Balances are computed and measured fast enough |
| Two inserts from the app could leave half a transfer | One database function |
| Editing amounts destroys history | Append-only with reversal and correction |
| Undoing a loan or saving after it was used gives impossible balances | State check after each reversal; found while testing the design, then fixed |
| Goals modelled as accounts hide where the money is | Goals are earmarks on real accounts |
| Large amounts lose precision in JSON | Money travels as text |
| RLS alone cannot stop a user corrupting their own ledger | No direct write grants on ledger tables |
| Month-end schedules drift | Dates computed from the first date |
| In-memory rate limits do nothing on serverless | Counter in Postgres |
| The free database plan has no backups and pauses when idle | Paid plan required before real users; see document 11 |
