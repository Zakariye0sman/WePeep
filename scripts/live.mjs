// The live site, run from this folder beside the development one: its own database, its own uploads, its own build
// and its own port, so that working on the site never disturbs what people are using.
//
//   npm run live:build     brings the live database up to date and builds the site as it is in this folder now
//   npm run live:start     serves that build on http://localhost:3200 (what the Cloudflare tunnel points at)
//   npm run live:status    says whether it is running and answering
//   npm run live:up | live:restart | live:down   (Windows, scripts/live-windows.ps1) the site and its tunnel, with no window
//
// To put a change online: commit it, `npm run live:build` (the site carries on meanwhile), then `npm run live:restart`.
//
// Its settings are the ones in `.env`, with those in `.env.production.local` on top (that file is never committed):
// the live database, the live uploads folder, and the address people reach it at. The live database is Postgres:
// Supabase's (docs/running/database.md), or, while the data is kept on this computer, the local one (scripts/local-db.mjs),
// which is then started here as the site needs it.
//
// While SITE_MODE there is "soon", prosophic.com shows only a coming-soon page (scripts/coming-soon.mjs) and the app is
// served to nobody; it can still be seen on this computer (npm run app:preview).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { liveSettings } from "./live-settings.mjs";
import { ensureLocal } from "./local-db.mjs";

export const LIVE_PORT = process.env.LIVE_PORT ?? "3200";
const DIST = ".next-live";
/** A new build is made here, beside the one being served, and takes its place when the site is next started: building
 *  never disturbs the site while people are using it. */
const NEXT_BUILD = ".next-live-build";
// (started by Windows at logon, the folder Node lives in is not on the PATH: npx is found beside this node itself)
process.env.PATH = `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ""}`;
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const shell = process.platform === "win32";

const what = process.argv[2];
if (what === "build") {
  const settings = liveSettings();
  const env = { ...process.env, ...settings, NEXT_DIST_DIR: NEXT_BUILD, NEXT_TELEMETRY_DISABLED: "1" };
  rmSync(NEXT_BUILD, { recursive: true, force: true });
  const stopDatabase = await ensureLocal(settings.DATABASE_URL);
  // (a migration waiting: the live database is copied first, and nothing is changed if it cannot be; scripts/live-copy.mjs)
  try {
    const { copyBeforeChange } = await import("./live-copy.mjs");
    const copied = await copyBeforeChange({ url: settings.DATABASE_URL, folder: settings.BACKUPS_DIR || "backups" });
    if (copied) console.log(`The live database as it was before this change: ${copied}`);
  } catch (error) {
    console.error(`The live database could not be copied before changing it, so nothing was changed: ${error instanceof Error ? error.message : error}`);
    await stopDatabase();
    process.exit(1);
  }
  // (each migration recorded as Supabase records it, so that its GitHub integration does not apply it again)
  try {
    const { migrate } = await import("./lib/postgres.mjs");
    const applied = await migrate(settings.DATABASE_URL, { log: (line) => console.log(`The live database: ${line}`) });
    if (!applied.length) console.log("The live database is up to date.");
  } catch (error) {
    console.error(`The live database could not be brought up to date, so nothing was built: ${error instanceof Error ? error.message : error}`);
    await stopDatabase();
    process.exit(1);
  }
  await stopDatabase();
  // (the types are checked first, by themselves: the build's own check, beside everything the build holds, ran out of
  // memory on this computer. Nothing is built if they do not check out.)
  const checked = spawnSync(npx, ["tsc", "--noEmit", "-p", "."], { stdio: "inherit", shell });
  if (checked.status !== 0) {
    console.error("The types did not check out, so nothing was built.");
    process.exit(checked.status ?? 1);
  }
  // (building adds its own folder to tsconfig.json's list; that is put back, so the project's files stay as committed)
  const tsconfig = readFileSync("tsconfig.json", "utf8");
  // (one helper collecting the pages, not three: on this computer three at once ran out of memory, next.config.ts)
  const built = spawnSync(npx, ["next", "build"], { env: { WEPEOP_BUILD_CPUS: "1", ...env, WEPEOP_TYPES_CHECKED: "1" }, stdio: "inherit", shell });
  writeFileSync("tsconfig.json", tsconfig);
  if (built.status === 0) console.log("Built. It goes online when the site is next started: npm run live:restart");
  else rmSync(NEXT_BUILD, { recursive: true, force: true });   // (a build that failed is never put online)
  process.exit(built.status ?? 1);
} else if (what === "start") {
  const settings = liveSettings();
  const soon = settings.SITE_MODE === "soon";
  // (BACKUPS_DIR: copies of the live database and uploads each day, kept a week, in backups/ unless .env.production.local
  // says otherwise; src/lib/site/backups.ts. Only the live site makes them.)
  const env = { ...process.env, BACKUPS_DIR: "backups", ...settings, NEXT_DIST_DIR: DIST, NEXT_TELEMETRY_DISABLED: "1", NODE_ENV: "production" };
  if (existsSync(`${NEXT_BUILD}/BUILD_ID`)) {
    // a finished new build is waiting: it takes the old one's place now
    try {
      rmSync(DIST, { recursive: true, force: true });
      renameSync(NEXT_BUILD, DIST);
    } catch (error) {
      // (held open, as by the app on this computer while the site is "soon": the coming-soon page does not need it)
      if (!soon) throw error;
      console.error(`The new build could not take the old one's place yet (${error instanceof Error ? error.message : error}). Stop the app preview, then start the site again.`);
    }
  }
  if (!soon && !existsSync(`${DIST}/BUILD_ID`)) {
    console.error("The live site has not been built yet: npm run live:build");
    process.exit(1);
  }
  // (answering only this computer itself: the tunnel reaches it here, and nothing else on the network can)
  // (--log: what it says goes to live.log, for when it is started with no window to say it in)
  const out = process.argv.includes("--log") ? openSync("live.log", "a") : "inherit";
  // (the live database on this computer is started with the site, and stopped with it; the coming-soon page needs none)
  const stopDatabase = soon ? async () => {} : await ensureLocal(settings.DATABASE_URL);
  const server = soon
    ? spawn(process.execPath, ["scripts/coming-soon.mjs"], { env: { ...process.env, LIVE_PORT }, stdio: ["ignore", out, out] })
    : spawn(npx, ["next", "start", "-H", "127.0.0.1", "-p", LIVE_PORT], { env, stdio: ["ignore", out, out], shell });
  const stop = () => server.kill();
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  server.on("exit", async (code) => {
    await stopDatabase();
    process.exit(code ?? 0);
  });
} else if (what === "status") {
  const settings = liveSettings();
  const soon = settings.SITE_MODE === "soon";
  try {
    const answer = await fetch(`http://127.0.0.1:${LIVE_PORT}${soon ? "/" : "/signin"}`, { redirect: "manual" });
    console.log(`The live site is running on this computer (port ${LIVE_PORT}${soon ? ", the coming-soon page only" : ""}) and answers ${answer.status}.`);
  } catch {
    console.log(`The live site is not running on this computer (nothing answers on port ${LIVE_PORT}). Start it: npm run live:start`);
  }
  try {
    const answer = await fetch(settings.AUTH_URL, { redirect: "manual" });
    const title = /<title>([^<]*)<\/title>/i.exec(await answer.text())?.[1] ?? "";
    console.log(`${settings.AUTH_URL} answers ${answer.status}${title ? ` ("${title}")` : ""}.`);
  } catch (error) {
    console.log(`${settings.AUTH_URL} does not answer: ${error instanceof Error ? error.message : error}`);
  }
} else {
  console.log("Usage: node scripts/live.mjs build | start | status");
  process.exit(1);
}
