// A fresh, empty database for a test file: a temporary SQLite file built from the project's own migrations. Call
// `withTestDatabase()` at the top of the file, BEFORE importing anything that imports "@/lib/db", then import those
// modules with `await import(...)` so they connect to it.
import { readFileSync, readdirSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import Database from "better-sqlite3";
import { afterAll } from "vitest";

export function withTestDatabase(): string {
  const folder = mkdtempSync(path.join(tmpdir(), "prosophic-test-db-"));
  const file = path.join(folder, "test.db");
  const migrations = path.join(process.cwd(), "prisma", "migrations");
  const database = new Database(file);
  for (const name of readdirSync(migrations).sort()) {
    const sql = path.join(migrations, name, "migration.sql");
    try {
      database.exec(readFileSync(sql, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" && (error as NodeJS.ErrnoException).code !== "ENOTDIR") throw error;
    }
  }
  database.close();
  process.env.DATABASE_URL = `file:${file.replace(/\\/g, "/")}`;
  process.env.FACTCHECK_PROVIDER = "none";   // no test ever calls an outside AI service
  afterAll(() => {
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      /* Windows may still hold the file for a moment: the temp folder is cleaned up by the system */
    }
  });
  return file;
}
