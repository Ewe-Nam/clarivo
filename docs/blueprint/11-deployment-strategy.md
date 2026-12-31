# 11. Deployment strategy

**Status:** proposed. The code is in a private GitHub repository and CI runs there. No hosted database or website has been created. Provider limits were looked up on 31 December 2026, mostly through search summaries; confirm them on the providers' pages before paying.

## Environments

| Environment | App | Database |
|---|---|---|
| Local | `next dev` | Local Supabase (needs Docker) or embedded engine |
| CI | GitHub Actions | Fresh local Supabase per run |
| Preview | Vercel preview per pull request | Separate non-production project with invented data |
| Production | Vercel, function region closest to the database | Supabase, `eu-west-1` like your existing projects |

Preview deployments never use production data.

## Cost

| Item | Private beta | Real users |
|---|---|---|
| Supabase | Free: 500 MB database, 1 GB files, no backups, pauses after a week idle | Pro, listed at $25 a month for the organisation's first project, more projects extra |
| Vercel | Hobby: free, **personal and non-commercial use only** | Pro; price not confirmed |
| Email | SMTP provider's free tier | Same until volume grows |
| Domain | Optional | Yearly fee |

**Two blockers to know now:**

1. **No free Supabase slot.** The free plan allows 2 active projects and your account already has 2: `mamfe-apostolic-portal` and `nunyasop`. Clarivo needs a paid plan, or one of those paused. Pausing takes that app offline.
2. **Vercel's free plan excludes commercial use.** Before Clarivo earns money, move to Pro or to Cloudflare, where your other Next.js apps already run.

Recommendation: develop locally and in CI at no cost, and pay for Supabase when the first real person's data goes in. Financial records should not live on a plan without backups.

## Release

1. Pull request passes every check and gets a preview.
2. Merge to `main`.
3. A protected job applies migrations, after a manual approval.
4. The app deploys. Migrations always work with the previous app version too.
5. Smoke test: sign in as a test user, record, reverse, check the balance.

**Going back:** the app returns to the previous deployment at once. The database only moves forward, with a new migration.

## Backup and restore

- Provider daily backups plus our own weekly encrypted dump.
- Restore schema and data together. The ledger's protective triggers reject a data-only load.
- After a restore, run the integrity check and compare counts and balances before reopening.

## Watching it

- Uptime check on a health route that touches the database.
- Nightly integrity job: unbalanced transactions, impossible goals or debts, overdue purges. Any result alerts the owner.
- Error reports with amounts and names removed. Provider logs are enough at first.

## Launch checklist

Domain and TLS, SMTP with SPF, DKIM and DMARC, production secrets, backups on and restore tested, security advisors clear, privacy notice and terms reviewed, Data Protection Commission registration, support address, incident owner.
