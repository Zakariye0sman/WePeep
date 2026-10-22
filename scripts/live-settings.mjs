// The live site's settings: `.env.production.local` (never committed), read the simple way (NAME="value" lines), which
// go on top of `.env`. For scripts/live.mjs and scripts/app-preview.mjs.
import { existsSync, readFileSync } from "node:fs";

export function liveSettings() {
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
