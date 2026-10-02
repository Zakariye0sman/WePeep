// Starts the app for the end-to-end tests: its own port and its own throwaway database (e2e.db), so the tests never
// touch the development data. Run by Playwright (playwright.config.ts); not meant to be run by hand.
import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";

const PORT = process.env.E2E_PORT ?? "3100";
const env = {
  ...process.env,
  DATABASE_URL: "file:./e2e.db",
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
};

for (const file of ["e2e.db", "e2e.db-journal", "e2e.db-wal", "e2e.db-shm"]) rmSync(file, { force: true });
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const migrated = spawnSync(npx, ["prisma", "migrate", "deploy"], { env, stdio: "inherit", shell: process.platform === "win32" });
if (migrated.status !== 0) process.exit(migrated.status ?? 1);

const server = spawn(npx, ["next", "dev", "-p", PORT], { env, stdio: "inherit", shell: process.platform === "win32" });
const stop = () => server.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
server.on("exit", (code) => process.exit(code ?? 0));
