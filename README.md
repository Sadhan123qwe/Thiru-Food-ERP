# Food Mix Manufacturing

Runs the daily work of a small food-mix business: purchases, raw-material stock, recipes, production planning, employee production reports, finished packets and handover to sales.

- **Owner**: plans, assigns employees or teams, issues material, approves production, sees all stock and reports.
- **Employee**: sees only their own orders on the phone, follows the ingredient sheet and reports packets and material.

Built with Next.js, TypeScript, PostgreSQL and Prisma.

## Start on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer. PostgreSQL is included for local use; nothing else has to be installed.

```bash
npm install
npm run setup
npm run dev
```

`npm run setup` creates `.env` with a random database password, starts the local database, creates the tables and asks for the **owner's name, username and password**. There is no default password. Open <http://localhost:3000> and sign in.

After restarting the computer, run `npm run db:start` before `npm run dev`.

Using your own PostgreSQL instead: copy `.env.example` to `.env`, set `DATABASE_URL`, then run `npm run setup`.

## First steps in the app

1. **Settings**: business name; add units for the way you buy, such as a 25 kg bag.
2. **Suppliers** and **Raw materials**. Enter what you already have with *Adjust stock → Add → Opening stock*.
3. **Products**, then a **recipe** for each. Activate the recipe.
4. **Employees**, with a username and password for each. Put people who work together into a **team**.
5. **Purchases**: enter the expiry date of each material. Every purchase line is kept as its own batch.
6. **Daily plan**: choose the products, packets and who makes them, review the ingredients, activate.
7. **Material allocation**: issue the ingredients. The employees can now start.
8. **Monitoring**: approve the reports. Only then can the packets be handed over to sales.

No sample data is shipped, so everything you see is your own.

## Use it on phones in the same building

Run the finished build on the computer that holds the data, because `npm run dev` serves only that computer reliably:

```bash
npm run build
npm start
```

Phones on the same Wi-Fi open `http://<computer's IP address>:3000`. Allow Node.js in the firewall for private networks. Keep `COOKIE_SECURE="false"` for this, since the connection is plain http; use it only on a network you trust.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Development server / production build / run the build |
| `npm run setup:owner` | Create the owner account, if there is none |
| `npm run owner:password` | Set a new password if the owner forgot theirs. Works only on the computer that runs the app |
| `npm run db:start`, `db:stop`, `db:status` | Local database |
| `npm run db:migrate` | Apply new database migrations |
| `npm run db:reconcile` | Check that every stock balance matches its ledger; changes nothing |
| `npm run db:backup`, `npm run db:restore` | See below |
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm test` | Unit and integration tests, on temporary databases |
| `npm run test:e2e` | A full business day in a real browser, on its own database `foods_e2e` |
| `npm run docs:db` | Regenerate the database documentation after a schema change |

The browser tests need `npm run build` first and a browser: `npx playwright install chromium`, or set `E2E_CHANNEL` to `chrome` or `msedge` to use an installed one. Tests never touch your data.

## Configuration

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | PostgreSQL connection |
| `APP_URL` | Public address of the app, used to refuse requests from other websites |
| `COOKIE_SECURE` | `true` on every https address |
| `BUSINESS_TIMEZONE` | Decides what "today" means. Default `Asia/Kolkata` |

## Backup and restore

**Local database**

```bash
npm run db:backup                      # to backups/, or: npm run db:backup -- D:/safe
npm run db:restore -- backups/foods-<date>
```

The database stops for a few seconds while it is copied. Restoring keeps the replaced data in `.postgres/data-before-restore-<date>`. Copy backups to another disk **together with `.env`**: it holds the password that belongs to the data. A backup contains all business data, so store it safely.

**Any other PostgreSQL server**

```bash
pg_dump --format=custom --file=foods.dump "postgresql://user:password@host:5432/foods"

createdb --host=host --username=user foods_restored
pg_restore --no-owner --dbname="postgresql://user:password@host:5432/foods_restored" foods.dump
```

Restore into a new database, check it with `npm run db:reconcile`, then point `DATABASE_URL` to it. `pg_dump` does not accept Prisma's `?schema=public`, so leave that part of the address out.

Make a backup every day and before every update, and try a restore once before you rely on it.

## Deployment

On a server with Node.js and PostgreSQL:

```bash
npm ci
npm run build
npm run db:migrate
npm run db:seed          # measurement units; safe to repeat
npm run setup:owner      # once
npm start                # port 3000; use -- -p 8080 for another one
```

Put a reverse proxy with https in front, set `APP_URL` to the public address and `COOKIE_SECURE="true"`, and keep the process running with a service manager. `GET /api/health` answers 200 while the app can reach its database. To update, make a backup and repeat the commands except `setup:owner`.

### Docker

Add `DB_PASSWORD=<letters and digits>` to `.env`, then:

```bash
docker compose up --build --detach
docker compose run --rm setup npx tsx scripts/setup-owner.ts
```

Backup: `docker compose exec -T db pg_dump -U foods -Fc foods > foods.dump`

## Look and logo

Colours, fonts and the glass effect are set once in `src/app/globals.css`. To use another copy of the logo, replace these files and build again:

- `src/components/brand/logo.svg`: the logo on the pages
- `src/app/icon.svg`: the small picture in the browser tab
- `src/app/apple-icon.png`: the picture when the app is added to an iPhone's home screen

## Documentation

- [Requirements and assumptions](docs/requirements.md)
- [Business workflows](docs/business-workflows.md)
- [Architecture](docs/architecture.md)
- [Database design](docs/database-design.md) and [ER diagram](docs/er-diagram.md)
- [API specification](docs/api-specification.md)
- [Implementation plan and checklists](docs/implementation-plan.md)

## Where things are

```
prisma/          Schema, migrations, measurement units
src/domain/      Calculations and status rules, without database access
src/services/    Stock engines, locking, reconciliation
src/modules/     One folder per business area: validation, permissions, transactions
src/app/api/     HTTP endpoints
src/app/owner/   Owner screens
src/app/employee/ Employee screens
src/components/brand/ Logo, leaves and the ring that shows progress
tests/           Unit, integration and browser tests
```

All stock changes go through `src/services`. Never write to a balance table directly.
