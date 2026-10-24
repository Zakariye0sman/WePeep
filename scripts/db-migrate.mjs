// Brings a database up to date with the migrations (supabase/migrations), each applied once and recorded the way
// Supabase records it (scripts/lib/postgres.mjs). The live site's is brought up to date by `npm run live:build`.
//
//   npm run db:migrate [-- <Postgres address>]      (the address: DATABASE_URL, or the development database)
import "dotenv/config";

import { migrate } from "./lib/postgres.mjs";

const url = process.argv[2] || process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:54329/prosophic_dev";
const applied = await migrate(url, { log: console.log });
console.log(applied.length ? `${applied.length} applied.` : "Up to date.");
