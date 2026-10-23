# The database

Where Prosophic's data is kept.

## Postgres

SQLite is for development. For production:

1. In `prisma/schema.prisma`, change `provider = "sqlite"` to `provider = "postgresql"`.
2. Install `@prisma/adapter-pg` and use it in `src/lib/db.ts` in place of the SQLite adapter.
3. Set `DATABASE_URL` to the Postgres address.
4. Delete `prisma/migrations` and run `npx prisma migrate dev --name init` against an empty Postgres database (SQLite migrations do not carry over).

The schema uses no SQLite-only types, and the queries use nothing database-specific.
