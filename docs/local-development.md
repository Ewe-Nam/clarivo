# Local development with Docker

Docker runs the real Supabase services on your computer: Postgres 17, Auth, the Data API and a test mailbox. The Supabase CLI manages them from `supabase/config.jsonc` and `supabase/migrations/`, so there is no Dockerfile or Compose file to maintain. The app itself runs outside Docker.

Tested on 31 December 2026 with Docker Desktop on Windows 11, and on Linux in GitHub Actions. Not tested on a Mac.

Docker is optional. `npm run try`, `npm run test:db` and `npm run test:e2e` work without it, on a throwaway Postgres.

## Install once

You need Node 24, about 10 GB of free disk space and 8 GB of memory or more.

**Windows**

1. Open PowerShell **as administrator**, run `wsl --install --no-distribution`, and restart the computer. This installs WSL 2, which Docker needs.
2. Install [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) and open it once. Docker Desktop is free for personal use and small companies; check its terms for larger ones.
3. In Docker Desktop, under **Settings > General**, keep **Use the WSL 2 based engine** on. Leave **Expose daemon on tcp://localhost:2375** off.
4. Under **Settings > Resources > Network**, set **Port binding behavior** to **Localhost by default**, then apply and restart. This step is required: by default Docker Desktop opens every container's ports to your network, and the local database uses a well-known password. The setting applies to all your Docker projects; one that needs other computers to connect must then ask for it, for example with `-p 0.0.0.0:8080:80`.
5. Open a new terminal, so that it finds `docker`.

**macOS:** install Docker Desktop and do step 4. **Linux:** Docker Engine needs no settings; Docker Desktop needs step 4.

Then, in the project folder:

```
npm ci
```

## Every day

| Step | Command |
|---|---|
| 1. Start Docker | Open Docker Desktop and wait until the engine is running |
| 2. Start Supabase and apply new migrations | `npm run db:start` |
| 3. Start the app | `npm run dev`, then open http://localhost:3000 |
| 4. Read the emails the app sends | Open http://127.0.0.1:54324 |
| 5. Test against the real services | `npm run test:local` |
| 6. Stop | Ctrl+C for the app, then `npm run db:stop` |

The first start downloads the images and takes several minutes.

| Other commands | What they do |
|---|---|
| `npm run db:status` | Shows the services, their health and their addresses. Secret keys are not shown |
| `npm run db:reset` | **Deletes all local data** and applies every migration again |

`npm run test:local` leaves invented people in the local database. Run `npm run db:reset` to clear them.

## Your data

Local data lives in a Docker volume. It survives `db:stop`, restarting Docker and restarting the computer. Only `db:reset`, or deleting the volume, removes it.

These commands cannot touch a hosted database. They take no options, so the CLI's `--remote` cannot be passed on, and they refuse a Docker engine that is not on this computer. The database tests also refuse any address that is not local. Calling `npx supabase` directly has no such protection.

## Settings

`npm run db:start` makes `.env.local` if there is none. It never changes an existing one.

| Variable | Value for local use |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:54321` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The local publishable key. It is meant for browsers |

No secret key is needed. Git ignores every `.env` file except `.env.example`.

The local stack uses well-known passwords and has no encryption. Its ports must therefore be open to this computer only. Every command here that uses the stack checks this, and stops everything if another computer could connect. Never put real financial data in it, and never open it to a network.

## Services

| Service | Port | Used for |
|---|---|---|
| API gateway | 54321 | One address for Auth and the Data API |
| Postgres 17 | 54322 | The database |
| Mailpit | 54324 | Catches every email; nothing is really sent |
| Auth, Data API | Inside Docker | Sign-in; reads and writes under the access rules |
| `pg_meta` | Inside Docker | Started by the CLI to describe the database |

Studio, Storage, Realtime, Edge Functions and logs are left out because the app does not use them yet. The list is at the top of `scripts/local-stack.ts`, and CI uses the same one.

## Changing the database

1. `npx supabase migration new <name>`, then write the SQL in the new file.
2. `npm run db:start` applies it and keeps your data. `npm run db:reset` proves that it also works from empty.
3. `npm run db:types`, then `npm run test:local`.

## Docker problems

| Message or sign | What to do |
|---|---|
| "Docker is not installed" | Open a new terminal after installing Docker Desktop |
| "Docker is not running" | Open Docker Desktop. If it does not start, run `wsl --status`; if WSL is missing, do step 1 above |
| Docker Desktop asks for virtualisation | Turn on Intel VT-x or AMD SVM in the computer's BIOS |
| "Docker is set to use another computer" | `docker context use default`, and unset `DOCKER_HOST` |
| "Stopped: other computers on your network could reach the database" | Do step 4 above |
| "port is already allocated" | Another Supabase project is running. Run `npx supabase stop` in its folder |
| "ports are not available" on Windows | Windows may have reserved the port. See `netsh interface ipv4 show excludedportrange protocol=tcp`; restarting the computer usually frees it |
| A service is unhealthy | `npm run db:stop`, then `npm run db:start`. Read its log with `docker logs supabase_auth_clarivo` |
| A migration fails | The message names the file. Fix it if it is new and not shared, then `npm run db:reset` |
| Sign-in fails after switching stacks | Delete `.env.local`, run `npm run db:start`, and restart `npm run dev` |
| An email link is refused | Links work once and for one hour. Ask for a new one |
| The disk is filling up | `docker system df` shows what is used. `docker image prune` removes unused images, for all your projects |
