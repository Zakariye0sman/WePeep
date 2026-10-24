// The one database connection: Postgres, through Prisma's driver adapter for node-postgres (docs/running/database.md).
// The live site's database is Supabase's (the owner, 23 October 2026), reached through its session pooler and only
// encrypted; in development and in the tests it is a Postgres on this computer (npm run db:local; tests/helpers).
// Connected the same way as the scripts connect (scripts/lib/postgres.mjs, clientConfig): keep the two alike.
import { readFileSync } from "node:fs";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";

const holder = globalThis as unknown as { prosophicDb?: PrismaClient };

/** Encrypted unless the database is on this computer; checked against DATABASE_SSL_CA when the owner gives it. */
function sslFor(address: URL) {
  if (["localhost", "127.0.0.1", "[::1]"].includes(address.hostname)) return false;
  const ca = process.env.DATABASE_SSL_CA;
  return ca ? { ca: readFileSync(ca, "utf8") } : { rejectUnauthorized: false };
}

/** With no address given: the development database on this computer (npm run db:local, scripts/local-db.mjs). */
const LOCAL_DEVELOPMENT = "postgresql://postgres:postgres@127.0.0.1:54329/prosophic_dev";

/** The database's address: DATABASE_URL, or the development database on this computer. */
export function databaseAddress(): string {
  return process.env.DATABASE_URL || LOCAL_DEVELOPMENT;
}

function connect(): PrismaClient {
  const address = new URL(databaseAddress());
  const ssl = sslFor(address);
  address.searchParams.delete("sslmode");   // (said by `ssl` instead: an address's own would override it)
  // (a few connections are plenty for one site; Supabase's free plan allows a few dozen in all)
  const max = Number(process.env.DATABASE_POOL_MAX) || 5;
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: address.toString(), ssl, max }) });
}

/**
 * Was a connection made earlier made by the client as it is now? After the data model changes, the generated client is
 * a new class, and a connection made by the old one knows neither the new tables nor the new columns.
 */
function upToDate(client: unknown): client is PrismaClient {
  return client instanceof PrismaClient;
}

// Kept on globalThis so that reloading code in development does not open a new connection each time -- unless the data
// model has changed since it was opened, in which case a running dev server gets a fresh one without being restarted.
export const db: PrismaClient = holder.prosophicDb && upToDate(holder.prosophicDb) ? holder.prosophicDb : connect();
if (process.env.NODE_ENV !== "production") holder.prosophicDb = db;
