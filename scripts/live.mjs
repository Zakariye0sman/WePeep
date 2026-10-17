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
// the live database, the live uploads folder, and the address people reach it at.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export const LIVE_PORT = process.env.LIVE_PORT ?? "3200";
const DIST = ".next-live";
/** A new build is made here, beside the one being served, and takes its place when the site is next started: building
 *  never disturbs the site while people are using it. */
const NEXT_BUILD = ".next-live-build";
// (started by Windows at logon, the folder Node lives in is not on the PATH: npx is found beside this node itself)
process.env.PATH = `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ""}`;
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const shell = process.platform === "win32";

/** The live settings: `.env.production.local`, read the simple way (NAME="value" lines). */
function liveSettings() {
  if (!existsSync(".env.production.local")) {
    console.error("There is no .env.production.local: the live site's settings (DATABASE_URL, AUTH_URL, STORAGE_LOCAL_DIR). See README, \"Putting it online\".");
    process.exit(1);
  }
  const settings = {};
  for (const line of readFileSync(".env.production.local", "utf8").split(/\r?\n/)) {
    const found = /^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/.exec(line);
    if (found) settings[found[1]] = found[2];
  }
  for (const needed of ["DATABASE_URL", "AUTH_URL", "STORAGE_LOCAL_DIR"]) {
    if (!settings[needed]) {
      console.error(`.env.production.local does not set ${needed}.`);
      process.exit(1);
    }
  }
  if (/dev\.db/.test(settings.DATABASE_URL)) {
    console.error("The live site must not use the development database (dev.db).");
    process.exit(1);
  }
  return settings;
}

const what = process.argv[2];
if (what === "build") {
  const settings = liveSettings();
  const env = { ...process.env, ...settings, NEXT_DIST_DIR: NEXT_BUILD, NEXT_TELEMETRY_DISABLED: "1" };
  rmSync(NEXT_BUILD, { recursive: true, force: true });
  // (a migration waiting: the live database is copied first, and nothing is changed if it cannot be; scripts/live-copy.mjs)
  try {
    const { copyBeforeChange, sqliteFile } = await import("./live-copy.mjs");
    const copied = await copyBeforeChange({ file: sqliteFile(settings.DATABASE_URL), folder: settings.DATABASE_BACKUPS || "backups" });
    if (copied) console.log(`The live database as it was before this change: ${copied}`);
  } catch (error) {
    console.error(`The live database could not be copied before changing it, so nothing was changed: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
  const migrated = spawnSync(npx, ["prisma", "migrate", "deploy"], { env, stdio: "inherit", shell });
  if (migrated.status !== 0) process.exit(migrated.status ?? 1);
  // (building adds its own folder to tsconfig.json's list; that is put back, so the project's files stay as committed)
  const tsconfig = readFileSync("tsconfig.json", "utf8");
  const built = spawnSync(npx, ["next", "build"], { env, stdio: "inherit", shell });
  writeFileSync("tsconfig.json", tsconfig);
  if (built.status === 0) console.log("Built. It goes online when the site is next started: npm run live:restart");
  else rmSync(NEXT_BUILD, { recursive: true, force: true });   // (a build that failed is never put online)
  process.exit(built.status ?? 1);
} else if (what === "start") {
  // (DATABASE_BACKUPS: a copy of the live database each day, kept a week, in backups/ unless .env.production.local says
  // otherwise; src/lib/backups.ts. Only the live site makes them.)
  const env = { ...process.env, DATABASE_BACKUPS: "backups", ...liveSettings(), NEXT_DIST_DIR: DIST, NEXT_TELEMETRY_DISABLED: "1", NODE_ENV: "production" };
  if (existsSync(`${NEXT_BUILD}/BUILD_ID`)) {
    // a finished new build is waiting: it takes the old one's place now
    rmSync(DIST, { recursive: true, force: true });
    renameSync(NEXT_BUILD, DIST);
  }
  if (!existsSync(`${DIST}/BUILD_ID`)) {
    console.error("The live site has not been built yet: npm run live:build");
    process.exit(1);
  }
  // (answering only this computer itself: the tunnel reaches it here, and nothing else on the network can)
  // (--log: what it says goes to live.log, for when it is started with no window to say it in)
  const out = process.argv.includes("--log") ? openSync("live.log", "a") : "inherit";
  const server = spawn(npx, ["next", "start", "-H", "127.0.0.1", "-p", LIVE_PORT], { env, stdio: ["ignore", out, out], shell });
  const stop = () => server.kill();
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  server.on("exit", (code) => process.exit(code ?? 0));
} else if (what === "status") {
  const settings = liveSettings();
  try {
    const answer = await fetch(`http://127.0.0.1:${LIVE_PORT}/signin`, { redirect: "manual" });
    console.log(`The live site is running on this computer (port ${LIVE_PORT}) and answers ${answer.status}.`);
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
