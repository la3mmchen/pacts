# Pacts

All your contracts, and quiet until one needs you.

Pacts keeps track of what a household runs (phone, power, insurance), pays off (loans) and builds up (pensions). The start page shows one decision at a time, or "Nothing to do."

## Try it

```bash
task run              # http://localhost:3010
task load-test-data   # sign in as lena or tom, password pacts-demo
```

Without the example data, the first visit asks you to create the first login. `task` lists everything else.

Running contracts are silent. Pacts only asks about those set to "Ask me before it renews". "Tired of something?" lists everything that runs, most expensive first.

## How it is built

| Part | What | Where |
|---|---|---|
| `client/` | React and Vite, served by nginx, which passes `/api` on to the API | port 3010 |
| `api/` | Express on Node 24, which runs the TypeScript directly | port 3011, this machine only |
| `data/` | One SQLite file, `pacts.db` | not in Git |

- **The API works out all dates and amounts** (`api/src/overview.ts`, `deadlines.ts`, `money.ts`). The client only puts them into words (`client/src/copy.ts`).
- **`GET /api/state`** returns the whole household at once. Every change is followed by a fresh one.
- **SQLite uses the driver built into Node**, so there is no database server and nothing to compile. To change the tables, add an entry to the end of `MIGRATIONS` in `api/src/db.ts`.

## Tests

`task test` runs the type checks and all tests (`task install` once before). `client/test/app.test.ts` clicks through the built app in a simulated page, against the real API. All tests use their own temporary data. They don't check how things look.

When you change the tables, extend the upgrade test in `api/test/db.test.ts`.

## Logins

- Each person has their own username and password. Everyone with a login sees and can change everything in the household.
- Others join with an invite link from the Household page. It works once, for seven days.
- Passwords are stored as scrypt hashes. Sessions last 30 days and end on the server when you sign out.
- Ten wrong passwords from one address block it for 15 minutes.

Change your password on the Household page. If someone forgot theirs, `task reset-password -- <username>` prints a new one and signs them out everywhere.

## Put it on a server

`docker-compose.prod.yml` runs the published images. You need an HTTPS proxy in front that passes on the `Host` header and sets `X-Forwarded-For`.

```bash
mkdir -p data && sudo chown 1000:1000 data
export SETUP_CODE=$(openssl rand -hex 16) && echo $SETUP_CODE
docker-compose -f docker-compose.prod.yml up -d
```

Then open Pacts and create the first login with that code.

GitHub Actions tests every push and pull request, and publishes the images for `main` and for version tags. `latest` appears with the first tag such as `v0.1.0`; until then, set `PACTS_VERSION=main`.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `COOKIE_SECURE` | `false` | Set to `true` when served over HTTPS |
| `TRUST_PROXY_HOPS` | `1` | Reverse proxies in front of the API, the app container included |
| `SETUP_CODE` | empty | Asked for when the first login is created. Required by `docker-compose.prod.yml` |
| `APP_BIND` | `127.0.0.1` | `0.0.0.0` opens the app to your network |
| `TZ` | `Europe/Berlin` | Decides when a new day starts |

## Backup

`task backup` copies the database to `data/backups`. On a server, run `docker-compose -f docker-compose.prod.yml exec -T api node src/backup.ts` every night and copy that folder somewhere else. "Download all data" on the Household page gives you the contracts and people as JSON.
