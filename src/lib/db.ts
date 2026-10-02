// The one database connection. SQLite through Prisma's driver adapter (see README, "Postgres", for production).
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { Prisma, PrismaClient } from "@/generated/prisma/client";

const holder = globalThis as unknown as { prosophicDb?: PrismaClient };

function connect(): PrismaClient {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
}

/** Does a connection made earlier know every table the data model has now? (It does not, right after the model changed.) */
function upToDate(client: PrismaClient): boolean {
  return Object.values(Prisma.ModelName).every((model) => model.charAt(0).toLowerCase() + model.slice(1) in client);
}

// Kept on globalThis so that reloading code in development does not open a new connection each time -- unless the data
// model has changed since it was opened, in which case a running dev server gets a fresh one without being restarted.
export const db: PrismaClient = holder.prosophicDb && upToDate(holder.prosophicDb) ? holder.prosophicDb : connect();
if (process.env.NODE_ENV !== "production") holder.prosophicDb = db;
