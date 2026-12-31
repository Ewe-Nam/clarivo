# Clarivo

Personal finance, first for people in Ghana, built on a double-entry ledger.

**Status:** phase 0 (foundation) is built and passes its checks, on this computer and on a real Supabase stack in GitHub Actions. It has not run on an online preview yet, so phase 0 is not finished. People can create an account, sign in, reset a password and turn on a second step. **They cannot record money yet:** the database can, but its screens are phase 1.

Design and decisions: [docs/blueprint](docs/blueprint/README.md).

## Try it

Needs Node 24. Docker is not needed.

```
npm ci
npm run try
```

Open http://localhost:3200. Emails are not sent; their links appear in the terminal. Everything is deleted when you stop it.

## Develop with the real services

With Docker Desktop running:

```
npm run db:start    # Supabase in Docker, with every migration applied
npm run dev         # http://localhost:3000; emails arrive at http://127.0.0.1:54324
npm run test:local  # database and browser tests on those services
npm run db:stop     # keeps your local data
```

Installation, settings, resetting and troubleshooting: [docs/local-development.md](docs/local-development.md).

## Checks

| Command | What it checks |
|---|---|
| `npm run lint`, `npm run typecheck` | Code rules and types |
| `npm test` | Money, dates and sign-in replies |
| `npm run test:db` | Ledger, access rules and simultaneous saves, on a throwaway Postgres 17 |
| `npm run test:e2e` | Sign-in journeys, accessibility and security headers, in a browser |

Without Docker, the browser tests use a small stand-in for Supabase's sign-in service, on a real Postgres. `.github/workflows/ci.yml` runs the same tests on the actual Supabase stack, and so does `npm run test:local` with Docker.

## Changing the database

Add a file with `npx supabase migration new <name>`, then run `npm run db:types`. With Docker, `npm run db:start` applies it. Never edit a migration that has been applied to a shared database.
