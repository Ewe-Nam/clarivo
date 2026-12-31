# Clarivo engineering blueprint

**Status:** approved on 31 December 2026, on the recommended answers below. Phase 0 is built and passes locally and on a real Supabase stack; only the online preview is left (document 12). Phases 1 to 5 exist only in these documents.

Clarivo is a personal finance platform, first for people in Ghana, built on a double-entry ledger.

| # | Document |
|---|---|
| 1 | [Product requirements](01-product-requirements.md) |
| 2 | [Functional specification: 17 modules](02-functional-specification.md) |
| 3 | [Non-functional requirements](03-non-functional-requirements.md) |
| 4 | [System architecture](04-system-architecture.md) |
| 5 | [Database architecture](05-database.md) and [schema.sql](schema.sql) |
| 6 | [Security architecture](06-security-architecture.md) |
| 7 | [UI/UX specification](07-ui-ux-specification.md) |
| 8 | [Accounting rules](08-accounting-rules.md) |
| 9 | [API and services](09-api-and-services.md) |
| 10 | [Testing strategy](10-testing-strategy.md) |
| 11 | [Deployment strategy](11-deployment-strategy.md) |
| 12 | [Roadmap](12-roadmap.md) |

## Repository assessment, before phase 0

`C:\dev\clarivo` was created on 31 December 2026 and was empty. There is no existing code, architecture, dependency, authentication, database or deployment configuration, and it is not yet a git repository. Nothing was overwritten.

Other projects in `C:\dev` were read, not changed, to learn your conventions:

| Found | Consequence here |
|---|---|
| Next.js 16, React 19, Tailwind 4, Zod, Vitest, npm | Same stack |
| `madwuma-poultry` keeps money as whole pesewas in a branded type | Same idea, extended to many currencies |
| `nunyasop` uses append-only finance tables, database functions and a `client_ref` | Same pattern, plus database tests in CI, which it lacks |
| Recent apps deploy to Cloudflare through OpenNext | A tested fallback to Vercel |
| Supabase: 4 projects, 2 active | No free slot left (document 11) |
| Docker, Supabase CLI and `psql` are not installed | Affects local database testing (document 10) |

## Major decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Double-entry ledger with signed whole-number postings | Transfers and loans cannot pose as income or spending |
| D2 | History is append-only; corrections reverse and replace | Past figures stay explainable |
| D3 | Balances are calculated, not stored | They cannot drift |
| D4 | Only database functions write to the ledger | Atomic, and safe even if the interface is bypassed |
| D5 | Savings goals are earmarks on real accounts | The money's location stays true |
| D6 | Main-currency value fixed at entry; revaluation shown separately | Old reports never change by themselves |
| D7 | No language model in the MVP | Not needed; protects privacy and cost |
| D8 | One Next.js app and Supabase, no extra services except SMTP | Least to run and pay for |

## Risks

| Risk | Level | Response |
|---|---|---|
| People stop entering transactions by hand | High | Three-action entry; MoMo-message entry could move earlier (Q5) |
| Leak of one user's data to another | Severe, unlikely | Several independent defences and CI tests |
| Ledger fault | Severe, unlikely | Constraints, property tests, nightly check |
| No backups on the free database plan | High | Paid plan before real users |
| Data protection registration or legal position not settled | High | Resolve before launch |
| Name conflict: "Clarivo" has not been checked for trademarks, domains or app stores | Medium | Check before any branding spend |
| Scope: 17 modules for a small team | High | MVP is phases 0 to 2 only |

## Decisions from the product owner

The recommended answers were accepted on 31 December 2026, with no paid services. For Q8, Docker was chosen; see [local development](../local-development.md).

| # | Question | Recommendation |
|---|---|---|
| Q1 | Is the MVP phases 0 to 2, with goals, debts and bills in phase 3? | Yes |
| Q2 | Where will the database live, given both free slots are used? | Build locally and in CI; go paid when real data arrives |
| Q3 | Is Clarivo commercial? This decides hosting and legal work | Assume yes |
| Q4 | Sign-in methods: email only, or Google too? Phone codes cost money per SMS | Email first, Google in phase 2 |
| Q5 | Should MoMo-message entry move into the MVP? It eases the biggest risk but adds work | After phase 2, before phase 3, if testers ask |
| Q6 | May financial text ever be sent to an outside language model? | No for now |
| Q7 | Can budgets start on payday instead of the 1st? It changes the budget table | Calendar months first |
| Q8 | Docker Desktop on this machine? | Yes, if it can spare the memory |
