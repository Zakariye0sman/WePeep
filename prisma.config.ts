// Where Prisma finds the data model, for making the client (`prisma generate`) and for comparing the model with the
// database (`npm run db:new-migration`). The migrations themselves are supabase/migrations, applied by
// scripts/lib/postgres.mjs and by Supabase, not by Prisma. The address is DATABASE_URL, or the development database on
// this computer (docs/running/database.md).
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:54329/prosophic_dev",
  },
});
