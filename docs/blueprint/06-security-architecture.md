# 6. Security architecture

**Status:** controls marked ✔ are built and tested, locally and in CI. The rest are requirements.

## What we protect against

| Threat | Main controls |
|---|---|
| One user reading another's data | RLS ✔, composite foreign keys ✔, no shared cache, isolation tests in CI |
| Stolen password | Optional TOTP enforced in the database ✔, sign-out everywhere that takes effect at once ✔, rate limits |
| Someone holding the unlocked phone | Hide amounts, idle lock after 15 minutes, fresh sign-in for sensitive actions |
| Tampering with history | Append-only ledger ✔, no write grants ✔, audit log ✔ |
| Leaked service key | Used in one server module, never in the browser, rotation runbook, secret scanning |
| Script injection | React escaping, strict Content Security Policy with nonces ✔, no raw HTML ✔ |
| Malicious uploads | Type check by content, private bucket, separate origin, forced download for PDFs |
| Spreadsheet formula injection | Escaped CSV cells |
| Dependency attack | Lockfile, `npm ci`, pinned CI actions, automated update and vulnerability checks |
| Phishing in our name | SPF, DKIM, DMARC; emails never ask for a PIN or password |

## Authentication

- Supabase Auth with secure, HTTP-only, same-site cookies through `@supabase/ssr`. ✔
- The server verifies the token on every request (`getClaims` or `getUser`). `getSession` alone is never trusted on the server.
- Password minimum 10 characters. Turn on leaked-password checking if the chosen Supabase plan includes it.
- Redirect targets after sign-in are fixed in code. ✔
- Email links open a page with a button; the one-time token is used only when it is pressed, because mail scanners open links by themselves. ✔
- Forms give the same answer whether or not an address has an account. Supabase limits emails per address only for real accounts, so that limit is logged and not shown. ✔
- A sign-out that fails says so, and is not logged as done. ✔
- A new password can be set only from a reset link, and signs out other devices. ✔

**Open points, to settle before launch:**

- **Shared rate limit.** Sign-in calls come from our server, so Supabase's limits per IP address (30 sign-ins in 5 minutes by default) may count all users together. Check how the hosted project sees addresses; if needed, raise that limit and add our own per person.
- **Lost phone.** There are no recovery codes. The set-up screen tells people to keep the key, and support needs a safe way to help those who did not.

## Authorisation

Three layers, each sufficient alone for reads: server check, RLS, function check. Anonymous visitors have no grants on any table or function. ✔

## Service role

Used for two jobs only: account purge and orphan file clean-up. Both run in one route that needs a secret header compared in constant time. Neither accepts a user id from a request; both read the list of due work from the database.

## Input, files, rate limits

- Zod schemas are strict: unknown keys are rejected.
- Receipts: random names under the user's folder, size and type set on the bucket and rechecked by content.

| Action | Limit |
|---|---|
| Sign-in, reset, confirmation email | Supabase Auth limits, plus CAPTCHA if abused |
| Record a transaction | 120 a minute per user, enforced inside the database function ✔ |
| Upload | 30 an hour |
| Export | 5 an hour |
| Deletion request | 3 a day |

## Browser headers

Content-Security-Policy, `frame-ancestors 'none'`, HSTS, `nosniff`, strict referrer policy, and a Permissions-Policy allowing the camera only for receipts.

## Audit and logs

- `audit_events` holds the action, record type, id and time. No amounts, names or notes. Users can read their own activity.
- Sign-ins, exports and second-factor changes are logged by the server through a function that accepts a fixed list of events only. ✔
- Application logs carry a request id and error code only.

## Secrets

| Variable | Where | Browser |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | All | Yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | All | Yes |
| `SUPABASE_SECRET_KEY` | Production server only | Never |
| `MAINTENANCE_SECRET` | Production server only | Never |
| SMTP credentials | Supabase dashboard | Never |

Checked at start-up with Zod. `.env*` is ignored by git except `.env.example`. CI searches the built browser files for secret names. Preview deployments never point at production data.

## Backup and recovery

- Daily provider backups on the paid plan, plus a weekly encrypted `pg_dump` stored outside Supabase, with the key kept elsewhere.
- Storage files are not part of database backups, so receipts need their own copy.
- A backup counts only after a restore is tested and balances match.
- After any restore, reapply deletions completed since the backup.

## Deletion and export

Seven-day wait that the browser cannot shorten ✔, then: delete files → `purge_user` ✔ → delete the sign-in. Each step can be repeated safely. Backups expire on their own schedule, which the privacy notice must state.

## Legal

- Ghana's Data Protection Act, 2012 (Act 843) requires data controllers to register with the Data Protection Commission before processing personal data. The Commission has announced fines for processing without registration. Fees were not found and must be confirmed with the Commission.
- Serving people in the UK or EU can bring their data protection laws into scope.
- Recording transactions without moving money is intended to stay outside payment licensing. **A Ghanaian lawyer should confirm this** and review the privacy notice and terms before launch.

## If something goes wrong

Contain (revoke sessions, rotate keys) → assess from audit and provider logs → fix → notify the Commission and affected users as the law requires → write up. A named owner is needed before launch.

## Before launch

Isolation tests pass, Supabase security advisors clear, dependency audit clear, restore drill done, headers verified, independent review of the ledger functions.
