# The database

Where Prosophic's data is kept, how its shape changes, and how it is copied and put back.

## Postgres, and Supabase

The data is in Postgres (the owner, 23 October 2026: "Move the database", to Supabase, which is connected to this repository on GitHub). Until 23 October it was SQLite files on this computer (`dev.db`, `live.db`); those migrations are in the history.

- **The live site's database** is Supabase's: its address is `DATABASE_URL` in `.env.production.local`, the project's **Session pooler** address (Supabase, Connect: "Session pooler", which works over IPv4 and keeps prepared statements; the direct address needs IPv6). It is always reached encrypted. Supabase signs its certificate with its own authority: to have the server checked too, download its certificate (Database settings, "SSL configuration") and give the file's path in `DATABASE_SSL_CA`. Until the owner gives that address, the live database is the one on this computer (`prosophic_live`, below).
- **On this computer**: a Postgres of the same major version as Supabase's (17), run from `node_modules` (embedded-postgres), its data in `.postgres/`, on port 54329, reachable from this computer only. `npm run db:local` starts it and keeps it running; the live site and the app preview start it themselves when their address is this one. It holds `prosophic_dev` (`npm run dev`, the address used when `DATABASE_URL` is empty; brought up to date each time it starts) and `prosophic_live` (changed only by `npm run live:build`, which copies it first). The browser tests start a Postgres of their own (`scripts/e2e-server.mjs`).
- **The tests** start a Postgres of their own for each run (`tests/helpers/postgres.ts`), make one database from the migrations, and give every test file an empty copy of it, dropped after.
- **The connection** (`src/lib/db.ts`) is Prisma's client through its driver for node-postgres, with a few connections at most (`DATABASE_POOL_MAX`, 5); the scripts connect the same way (`scripts/lib/postgres.mjs`).

## How its shape changes: migrations

The data model is `prisma/schema.prisma`. The changes to the database are SQL files in `supabase/migrations/`, named `<14-digit version>_<name>.sql`, applied in order, each once, each in a transaction of its own. The first, `20261023120000_baseline.sql`, is the whole model as it was on 23 October 2026.

- **A change to the model**: edit `schema.prisma`, then `npm run db:new-migration -- <name>`. It works out the SQL from the migrations there are to the model as it is now (against a database made for the purpose, then deleted) and writes the new file. Read it before committing: it is what will run on the live database.
- **Applying them**: `npm run db:migrate [-- <address>]` (the development database by default); `npm run live:build` does it for the live database, after copying it. Each is recorded in `supabase_migrations.schema_migrations`, the table Supabase records its own in, so Supabase's GitHub integration never applies one twice. With "Deploy to production" switched on in that integration, Supabase applies a new migration itself when it reaches the `main` branch.
- **Closed to Supabase's Data API**: Supabase serves the `public` schema through its own API to anyone holding the project's public key. Prosophic does not use that API, so every table has row-level security on and no policy, which shuts it; the site's own connection, as the tables' owner, is not affected. A new migration that makes a table does the same (`db:new-migration` adds it).

## Copies

- **Every day** the live site copies every table's rows into `backups/` (`database-<date>-<time>.json.gz`), with the uploads, and keeps each copy a week (`src/lib/site/backups.ts`). Supabase's free plan makes no copies of its own (its paid plans do), so these are the ones there are.
- **Before a change**: `npm run live:build` copies the live database before it applies a migration (`database-<date>-<time>-before-<name>.json.gz`, `scripts/live-copy.mjs`).
- **Putting one back**: `npm run db:restore -- <copy> [<address>]` into a database that has been migrated and is empty. It refuses one with anything in it.
- **The old SQLite file**: `npm run db:copy-sqlite -- <file> <address>` copied `live.db` into Postgres (every table, in one transaction).

## Things to know

- **A free Supabase project is paused after a week without use**; it is woken from Supabase's dashboard. The live site on this computer uses it every few minutes while it runs.
- **Searches ignore capitals** (`mode: "insensitive"`), as they did on SQLite, whose `LIKE` did by itself.
- **Order**: where two rows are alike in what they are sorted by, the query says what comes next, since Postgres, unlike SQLite, gives no order of its own.
