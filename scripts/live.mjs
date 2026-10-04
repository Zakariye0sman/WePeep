// The live site, run from this folder beside the development one: its own database, its own uploads, its own build
// and its own port, so that working on the site never disturbs what people are using.
//
//   npm run live:build     brings the live database up to date and builds the site as it is in this folder now
//   npm run live:start     serves that build on http://localhost:3200 (what the Cloudflare tunnel points at)
//   npm run live:status    says whether it is running and answering
//
// To put a change online: commit it, `npm run live:build`, then stop and start `live:start` again.
//
// Its settings are the ones in `.env`, with those in `.env.production.local` on top (that file is never committed):
// the live database, the live uploads folder, and the address people reach it at.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const LIVE_PORT = process.env.LIVE_PORT ?? "3200";
const DIST = ".next-live";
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
  const env = { ...process.env, ...liveSettings(), NEXT_DIST_DIR: DIST, NEXT_TELEMETRY_DISABLED: "1" };
  const migrated = spawnSync(npx, ["prisma", "migrate", "deploy"], { env, stdio: "inherit", shell });
  if (migrated.status !== 0) process.exit(migrated.status ?? 1);
  // (building adds its own folder to tsconfig.json's list; that is put back, so the project's files stay as committed)
  const tsconfig = readFileSync("tsconfig.json", "utf8");
  const built = spawnSync(npx, ["next", "build"], { env, stdio: "inherit", shell });
  writeFileSync("tsconfig.json", tsconfig);
  process.exit(built.status ?? 1);
} else if (what === "start") {
  const env = { ...process.env, ...liveSettings(), NEXT_DIST_DIR: DIST, NEXT_TELEMETRY_DISABLED: "1", NODE_ENV: "production" };
  if (!existsSync(`${DIST}/BUILD_ID`)) {
    console.error("The live site has not been built yet: npm run live:build");
    process.exit(1);
  }
  // (answering only this computer itself: the tunnel reaches it here, and nothing else on the network can)
  const server = spawn(npx, ["next", "start", "-H", "127.0.0.1", "-p", LIVE_PORT], { env, stdio: "inherit", shell });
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
