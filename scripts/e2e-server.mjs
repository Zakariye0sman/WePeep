// Starts the app for the end-to-end tests: its own port and its own throwaway database (a Postgres of its own on this
// computer, the same major version as Supabase's, made for the run and deleted after it), so the tests never touch the
// development data. Run by Playwright (playwright.config.ts); not meant to be run by hand.
import { spawn } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import EmbeddedPostgres from "embedded-postgres";

import { migrate } from "./lib/postgres.mjs";

const PORT = process.env.E2E_PORT ?? "3100";
const DATABASE_PORT = Number(process.env.E2E_DATABASE_PORT ?? 55440);

const folder = mkdtempSync(path.join(tmpdir(), "prosophic-e2e-pg-"));
const database = new EmbeddedPostgres({ databaseDir: folder, user: "postgres", password: "e2e", port: DATABASE_PORT, persistent: false, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: () => {} });
await database.initialise();
await database.start();
await database.createDatabase("prosophic_e2e");
const url = `postgresql://postgres:e2e@127.0.0.1:${DATABASE_PORT}/prosophic_e2e`;
await migrate(url);

const env = {
  ...process.env,
  DATABASE_URL: url,
  AUTH_URL: `http://localhost:${PORT}`,
  AUTH_SECRET: process.env.AUTH_SECRET ?? "e2e-only-secret-not-used-anywhere-else",
  EMAIL_SERVER_HOST: "",          // no mail server: sign-in links go to .dev-mail/ and are shown on the page
  FACTCHECK_PROVIDER: "none",     // the tests never call an outside AI service
  STORAGE_DRIVER: "local",
  STORAGE_LOCAL_DIR: "./.e2e-storage",
  WORKER_IN_APP: "1",
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_DIST_DIR: ".next-e2e",     // its own build folder: `npm run dev` may be running beside it
  NEWS_FEEDS: "off",              // the tests never ask a newsroom's server for anything
  GNEWS_API_KEY: "",
  // Sign in with Apple, set up with a key made here for the run (Apple knows nothing of it): enough for the sign-in
  // page to offer Apple, which is all the tests look at. They never go to Apple.
  AUTH_APPLE_ID: "com.prosophic.e2e",
  AUTH_APPLE_TEAM_ID: "E2ETEAM000",
  AUTH_APPLE_KEY_ID: "E2EKEY0000",
  AUTH_APPLE_KEY: generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).trim().replace(/\n/g, "\\n"),
  AUTH_APPLE_SECRET: "",
};

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const server = spawn(npx, ["next", "dev", "-p", PORT], { env, stdio: "inherit", shell: process.platform === "win32" });
const stop = () => server.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
server.on("exit", async (code) => {
  await database.stop().catch(() => {});
  rmSync(folder, { recursive: true, force: true });
  process.exit(code ?? 0);
});
