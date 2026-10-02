// The one database connection. SQLite through Prisma's driver adapter (see README, "Postgres", for production).
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { PrismaClient } from "@/generated/prisma/client";

const holder = globalThis as unknown as { prosophicDb?: PrismaClient };

function connect(): PrismaClient {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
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
