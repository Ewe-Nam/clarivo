# 3. Non-functional requirements

**Status:** proposed. Targets are requirements to test against, not measurements, unless marked.

| Area | Requirement | How it is checked |
|---|---|---|
| Correctness | Every transaction sums to zero. Net worth equals opening balances plus income minus expenses plus adjustments (at booked rates) | Database constraint, nightly check, property tests |
| Correctness | No floating-point arithmetic on money | Lint rule on the money module, `bigint` types |
| Speed | Largest Contentful Paint under 2.5 s and Interaction to Next Paint under 200 ms at the 75th percentile on mobile | Lighthouse in CI, field data |
| Speed | Dashboard queries under 150 ms in the database at 20,000 transactions | Load test. An embedded Postgres run already measured 4 to 23 ms per query; hosted figures will differ |
| Weight | At most 180 KB of compressed JavaScript on the entry screen. Charts load only where used | Bundle check in CI |
| Networks | Entry works on slow 3G. A failed save keeps the form and retries with the same `client_ref` | Playwright with throttling |
| Availability | 99.5% a month for the beta | Uptime check |
| Recovery | Beta: lose at most 24 h of data, back within 8 h. Public launch: decide on point-in-time recovery | Restore drill before launch, then quarterly |
| Accessibility | WCAG 2.2 AA. Full keyboard use, 44 px touch targets, no meaning by colour alone, usable at 200% zoom | axe in CI plus a manual screen-reader pass |
| Browsers | Last two versions of Chrome, Edge, Safari, Firefox and Samsung Internet; 360 px width and up | Playwright matrix |
| Localisation | Text in message files from the start. `Intl` formats dates and numbers. English first | Lint for literal text in components |
| Expansion | A new currency, country, institution or default category needs only rows | Review |
| Privacy | No amounts, payees, notes or counterparties in logs, error reports or URLs | Log scrubber test |
| Maintainability | Strict TypeScript, no `any` in money or ledger code, generated database types | CI |
| Cost | Zero extra services for a private beta beyond an SMTP provider's free tier; see document 11 | Monthly review |

## Known limits

- **One writer per user at a time.** The ledger takes a lock per user while saving. This is invisible to a person and makes races impossible. Bulk import must therefore run in batches.
- **Balances are computed, not stored.** This removes a whole class of drift bugs. If one user passes about 100,000 transactions, add monthly totals as a rebuildable cache.
