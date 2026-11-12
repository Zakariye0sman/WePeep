// Starts the app for the end-to-end tests: its own port and its own throwaway database (a Postgres of its own on this
// computer, the same major version as Supabase's, made for the run and deleted after it), so the tests never touch the
// development data. Run by Playwright (playwright.config.ts); not meant to be run by hand.
import { spawn, spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

import { migrate } from "./lib/postgres.mjs";

const PORT = process.env.E2E_PORT ?? "3100";
const DATABASE_PORT = Number(process.env.E2E_DATABASE_PORT ?? 55440);
const FOLDER_PREFIX = "prosophic-e2e-pg-";

// (Playwright stops this server by force after each file, so the database below may never be stopped and deleted: it
// can be left running, holding its port, and the next run's would not start. What earlier runs left is cleared first.
// Two runs never go at once: playwright.config.ts, one worker.)
/** What started the process `pid` (its command line), or "" when there is none. */
function commandLine(pid) {
  const asked =
    process.platform === "win32"
      ? spawnSync("powershell", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`], { encoding: "utf8" })
      : spawnSync("ps", ["-p", String(pid), "-o", "args="], { encoding: "utf8" });
  return asked.stdout?.trim() ?? "";
}
for (const name of readdirSync(tmpdir()).filter((one) => one.startsWith(FOLDER_PREFIX))) {
  const left = path.join(tmpdir(), name);
  try {
    const pid = Number(readFileSync(path.join(left, "postmaster.pid"), "utf8").split(/\r?\n/)[0]);
    // (only that database: a number an old run wrote down may belong to something else by now)
    if (pid > 0 && commandLine(pid).includes(name)) {
      if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
      else process.kill(pid, "SIGKILL");
    }
  } catch {
    // (no database was running there)
  }
  try {
    rmSync(left, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
  } catch {
    // (still held for a moment: the next run clears it)
  }
}

const folder = mkdtempSync(path.join(tmpdir(), FOLDER_PREFIX));
const database = new EmbeddedPostgres({ databaseDir: folder, user: "postgres", password: "e2e", port: DATABASE_PORT, persistent: false, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: () => {} });
try {
  await database.initialise();
  await database.start();
} catch (error) {
  console.error(`The test database could not start on port ${DATABASE_PORT} (is something else using it?): ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
await database.createDatabase("prosophic_e2e");
const url = `postgresql://postgres:e2e@127.0.0.1:${DATABASE_PORT}/prosophic_e2e`;
await migrate(url);

const env = {
  ...process.env,
  DATABASE_URL: url,
  AUTH_URL: process.env.E2E_PUBLIC_URL ?? `http://localhost:${PORT}`,
  AUTH_SECRET: process.env.AUTH_SECRET ?? "e2e-only-secret-not-used-anywhere-else",
  EMAIL_SERVER_HOST: "",          // no mail server: sign-in links go to .dev-mail/ and are shown on the page
  FACTCHECK_PROVIDER: "none",     // the tests never call an outside AI service
  STORAGE_DRIVER: "local",
  STORAGE_LOCAL_DIR: "./.e2e-storage",
  WORKER_IN_APP: "1",
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_DIST_DIR: ".next-e2e",     // its own build folder: `npm run dev` may be running beside it
  NEWS_FEEDS: "off",              // the tests never ask a newsroom's server for anything
  PROTECTED_PLACES: "off",        // nor OpenStreetMap for shelters and clinics (src/lib/places/protect.ts)
  GNEWS_API_KEY: "",
  // (the map is Mapbox's only, since 8 November 2026, and it counts against the owner's account: whatever .env holds,
  // a test run has a map only when it is given one for the purpose, E2E_MAPBOX_TOKEN; GitHub's run has the repository's
  // MAPBOX_TOKEN secret, .github/workflows/browser-tests.yml. Without it, the map test's bubbles cannot be seen.)
  NEXT_PUBLIC_MAPBOX_TOKEN: process.env.E2E_MAPBOX_TOKEN ?? "",
  NEXT_PUBLIC_MAPBOX_STYLE: "",
  // Sign in with Apple, set up with a key made here for the run (Apple knows nothing of it): enough for the sign-in
  // page to offer Apple, which is all the tests look at. They never go to Apple.
  AUTH_APPLE_ID: "com.prosophic.e2e",
  AUTH_APPLE_TEAM_ID: "E2ETEAM000",
  AUTH_APPLE_KEY_ID: "E2EKEY0000",
  AUTH_APPLE_KEY: generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).trim().replace(/\n/g, "\\n"),
  AUTH_APPLE_SECRET: "",
};

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const run = (args) => spawnSync(npx, args, { env, stdio: "inherit", shell: process.platform === "win32" }).status ?? 1;
/** Stops the database and ends, for what is done before the app would start. */
async function finish(code) {
  await database.stop().catch(() => {});
  rmSync(folder, { recursive: true, force: true });
  process.exit(code);
}
// (the demo people, posts and events, for screens with something on them: .github/workflows/screens.yml)
if (process.env.E2E_SEED === "1" && run(["tsx", "prisma/seed.ts"]) !== 0) {
  console.error("The demo data could not be put in the test database.");
  await finish(1);
}
// (the production build, with a database to read as it makes the pages it can: then nothing else)
if (process.env.E2E_BUILD_ONLY === "1") {
  const built = run(["next", "build"]);
  rmSync(env.NEXT_DIST_DIR, { recursive: true, force: true });
  await finish(built);
}
// (a temporary link for the owner to try the app: .github/workflows/preview.yml. The production build, which is quick to
// use, and a made-up person already signed in, for scripts/preview-proxy.mjs to be)
const shown = Boolean(process.env.E2E_PUBLIC_URL);
if (shown) {
  if (run(["next", "build"]) !== 0) await finish(1);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query(`UPDATE "User" SET "onboardedAt" = now() WHERE username = 'mara_k'`);
  await client.query(`INSERT INTO "Session" ("sessionToken", "userId", expires, "updatedAt") SELECT $1, id, now() + interval '1 day', now() FROM "User" WHERE username = 'mara_k'`, [process.env.PREVIEW_SESSION]);
  await client.end();
}
const server = spawn(npx, shown ? ["next", "start", "-H", "127.0.0.1", "-p", PORT] : ["next", "dev", "-p", PORT], { env, stdio: "inherit", shell: process.platform === "win32" });
const stop = () => server.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
server.on("exit", async (code) => {
  await database.stop().catch(() => {});
  rmSync(folder, { recursive: true, force: true });
  process.exit(code ?? 0);
});
