// The one database connection. SQLite through Prisma's driver adapter (see README, "Postgres", for production).
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { PrismaClient } from "@/generated/prisma/client";

const holder = globalThis as unknown as { prosophicDb?: PrismaClient };

function connect(): PrismaClient {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
}

// (kept on globalThis so that reloading code in development does not open a new connection each time)
export const db: PrismaClient = holder.prosophicDb ?? connect();
if (process.env.NODE_ENV !== "production") holder.prosophicDb = db;
