# Pacts

All your contracts, and quiet until one needs you.

Pacts keeps track of what a household runs (phone, power, insurance), pays off (loans) and builds up (pensions). The start page shows one decision at a time, or "Nothing to do." Below is a timeline: renewals, contracts that end, yearly payments, round anniversaries, loans paid off and pensions starting. Yearly payments and anniversaries go by the day a contract began. The eye in the bar shows who changed what lately. Each contract shows when it was last updated. When nothing needs a decision, the start page asks about one contract at a time that nobody has looked at since the import, or for six months. "All still right" on its page, or any change to its details, settles it.

## Try it

```bash
task run              # http://localhost:3010
task load-test-data   # sign in as lena or tom, password pacts-demo
```

Without the example data, the first visit asks you to create the first login. `task` lists everything else.

Running contracts are silent. Pacts only asks about those with a reminder, 30 days before the last day to cancel: "Remind me on 3 July" on the page of a contract. Choose them all in one place under "What's ahead". "Keep it, no reminder" stops Pacts from asking about a contract or listing it under "Tired of something?". "Save" marks a contract to come back to, and a button beside the eye then leads back to it (on phones, a link on the start page). "Tired of something?" lists everything else that runs, most expensive first. The search at the top finds names, notes, numbers and people, also with typos, and understands phrases such as "over 50 €", "ends 2027" or "no date". It works in the browser and asks no other service. "Overview" shows where the money goes: by category, type, person or company.

There are six types of contracts:

| Type | What it shows besides the cost |
|---|---|
| Subscription or service | When you can cancel |
| Insurance | The same, plus what it covers and what you pay yourself |
| Home & energy | The same, plus whether your payments cover the power or gas you use. If not, Pacts prepares a letter that asks for a payment that fits. You send it yourself |
| Loan | How much is paid back, and when it will be done |
| Pension or savings | What it is worth, and the actual interest a year |
| Income | What comes in, such as a salary, rent from tenants or benefits. It never counts as a cost, and Pacts does not ask about it unless you switch that on |

One contract can hold several insurances, such as liability, legal costs and a bicycle. "Add another insurance" under "Edit details" gives each its own block with a name, what it covers, a policy number, a note and its share of the cost. The contract keeps the price, the dates and the documents, and nothing is added up from the shares. If you can cancel one without the others, add a contract for each instead.

For loans and savings, add the figures from the statement you get once a year. A loan is then counted on from there, so extra payments and a new rate are in it. For savings, Pacts compares what you paid in with what it is worth now. Contracts from before there were types got a guessed one: "All contracts" asks you to check them.

When the cost of a contract changes, Pacts keeps the old price and shows it: "€54.00 now, €49.00 until March 2026." Changes within a month of adding the contract, or of the last change, count as corrections. The month is when you entered the new price, so enter it once it applies. Earlier prices can be removed under "Edit details".

## How it is built

| Part | What | Where |
|---|---|---|
| `client/` | React and Vite, served by nginx, which passes `/api` on to the API | port 3010 |
| `api/` | Express on Node 24, which runs the TypeScript directly | only through the app, under `/api` |
| `data/` | One SQLite file, `pacts.db` | not in Git |

- **The API works out all dates and amounts** (`api/src/overview.ts`, `deadlines.ts`, `money.ts`). The client only puts them into words (`client/src/copy.ts`).
- **English and German:** all texts are in `client/src/i18n/en.ts` and `de.ts`. The type check fails if one is missing in German. The app follows the browser's language, and everyone can switch in the menu. Cancellation letters are always in German.
- **`GET /api/state`** returns the whole household at once. Every change is followed by a fresh one.
- **SQLite uses the driver built into Node**, so there is no database server and nothing to compile. To change the tables, add an entry to the end of `MIGRATIONS` in `api/src/db.ts`.

## Tests

`task test` runs the type checks and all tests (`task install` once before). `client/test/app.test.ts` clicks through the built app in a simulated page, against the real API. All tests use their own temporary data. They don't check how things look.

When you change the tables, extend the upgrade test in `api/test/db.test.ts`.

## Logins

- Each person has their own username and password. Everyone with a login sees and can change everything in the household.
- Others join with an invite link from the Household page. It works once, for seven days.
- Names can be changed there too, and a person can become a thing or the other way round. Someone with a login stays a person.
- Passwords are stored as scrypt hashes. Sessions last 30 days and end on the server when you sign out.
- Ten wrong passwords from one address block it for 15 minutes.

Change your password on the Household page. If someone forgot theirs, `task reset-password -- <username>` prints a new one and signs them out everywhere.

## Put it on a server

`docker-compose.prod.yml` runs the published images. You need an HTTPS proxy in front that passes on the `Host` header and sets `X-Forwarded-For`.

```bash
mkdir -p data && sudo chown 1000:1000 data && sudo chmod 700 data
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
| `PAPERLESS_URL` | empty | Address the API uses to reach Paperless-ngx |
| `PAPERLESS_PUBLIC_URL` | `PAPERLESS_URL` | Address your browser uses to open documents |
| `PAPERLESS_API_TOKEN` | empty | Token of the Paperless user Pacts reads with |
| `APP_BIND` | `127.0.0.1` | `0.0.0.0` opens the app to your network |
| `TZ` | `Europe/Berlin` | Decides when a new day starts |

## Documents from Paperless

With `PAPERLESS_URL` and `PAPERLESS_API_TOKEN` set, contracts show their documents from [Paperless-ngx](https://docs.paperless-ngx.com). Pacts suggests what could belong to a contract, going by the title and the sender of each document (`api/src/matching.ts`). Often nothing fits, and then it says so. You can search for more, which also looks inside the documents.

**Many documents at once:** a contract can take everything with a tag, or everything from a sender. New documents then show up by themselves, and the contract's page shows the newest three. Pacts asks about this on its own in two cases:

- Paperless has documents with the contract's tag.
- More than five documents are from the contract's company, and no other contract is with that company.

**The contract's tag** is on its page, to copy or to change, until a tag is linked. It is `pacts:` and the contract's number. An imported contract keeps its own one, or has `c:` and the start of its old ID. Create the tag in Paperless with the same name.

For everything else, search for the sender or the tag on the contract's documents page.

Pacts stores only the numbers of documents, senders and tags, also of those you turned down. It never changes anything in Paperless.

**Everyone with a Pacts login can find the titles of all documents this token can see.** Opening one needs a Paperless login. Best use a Paperless user of its own that may only view what the household should see.

## Move over from the contracts app

The import reads a backup file of the older [contracts](https://github.com/la3mmchen/contracts) app. It never connects to that app, so nothing there is changed or deleted.

1. Create the people's logins in Pacts first, with the same names as in contracts. Missing people are added without a login.
2. Get the backup: `curl -fsS http://localhost:3001/api/contracts/export/json -o contracts-backup.json` (add `-H "X-API-Key: <API_TOKEN>"` if contracts has a login).
3. See what would happen: `task import-contracts FILE=/full/path/contracts-backup.json`
4. Do it: the same with `WRITE=yes`. A database backup is written first.

You can repeat it: contracts that are already in Pacts are skipped, never overwritten. On a server, pipe the file in:
`docker-compose -f docker-compose.prod.yml exec -T api node src/import-contracts.ts --write < contracts-backup.json`

**Fill in what is missing:** add `FILL=yes` (or `--fill`) to complete contracts that were imported before, for example after confirming cancellation terms in contracts. It only fills in empty contact details, start dates, cancellation terms and documents, and asks first about contracts marked "could be optimized" there. What someone entered in Pacts stays, and no contracts are added.

If Paperless is connected, documents with the contract's tag there (its own one, or `c:` and the start of its ID) are linked too. Documents that were only matched by correspondent are not.

Pacts has no fields for tags and custom fields, so they end up in the notes. Tags are kept there but not shown. Attached files, the history of notes and answers about needs stay behind. Amounts in other currencies are not converted, but noted. Loans have to be changed by hand to the type "Loan".

## Backup

`task backup` copies the database to `data/backups`. On a server, run `docker-compose -f docker-compose.prod.yml exec -T api node src/backup.ts` every night and copy that folder somewhere else. "Download all data" on the Household page gives you the contracts and people as JSON.
