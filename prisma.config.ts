// Where Prisma finds the schema and the database. The connection address comes from the environment (DATABASE_URL):
// a file in development ("file:./dev.db"), Postgres in production.
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
