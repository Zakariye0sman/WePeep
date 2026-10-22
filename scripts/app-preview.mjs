// A look at the app from this computer (the owner, 18 October 2026: "open the mobile app in vscode on the right side
// panel"): http://localhost:3400 shows the app as the installed app shows it, in VS Code's Simple Browser
// (Ctrl+Shift+P, "Simple Browser: Show") or any browser on this computer. It is a small go-between in front of the app:
// every page is the app's own, with two changes made on the way, for this computer only. Each page is marked as the app
// (data-app on <html>, which the installed app sets for itself: src/lib/app.ts, APP_BOOT), and the header that keeps the
// site out of other pages' frames is left off, since the Simple Browser shows a page in a frame. It answers this
// computer only.
//
// The app it shows is the live site (port 3200), except while prosophic.com shows only the coming-soon page (SITE_MODE
// "soon" in .env.production.local; the owner, 22 October 2026: the app "only on this PC"). Then the live build is
// started here, for this computer alone (port 3201), with the live database and uploads, and stops with the preview.
// It is seen signed out: Google sends a sign-in back to prosophic.com, so signing in is not offered. Notifications to
// phones and the daily copies are off in it.
//
//   npm run app:preview      (Ctrl+C to stop)
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import http from "node:http";

import { liveSettings } from "./live-settings.mjs";

const PORT = Number(process.env.APP_PREVIEW_PORT) || 3400;
const settings = liveSettings();
const SOON = settings.SITE_MODE === "soon";
const APP = { host: "127.0.0.1", port: SOON ? 3201 : Number(process.env.LIVE_PORT) || 3200 };

if (SOON) {
  if (!existsSync(".next-live/BUILD_ID")) {
    console.error("The app has not been built yet: npm run live:build, then npm run live:restart");
    process.exit(1);
  }
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", APP.host, "-p", String(APP.port)], {
    env: {
      ...process.env,
      ...settings,
      AUTH_URL: `http://localhost:${PORT}`,
      AUTH_GOOGLE_ID: "",
      AUTH_GOOGLE_SECRET: "",
      AUTH_APPLE_ID: "",
      VAPID_PUBLIC_KEY: "",
      VAPID_PRIVATE_KEY: "",
      BACKUPS_DIR: "",
      NEXT_DIST_DIR: ".next-live",
      NEXT_TELEMETRY_DISABLED: "1",
      NODE_ENV: "production",
    },
    stdio: ["ignore", "inherit", "inherit"],
  });
  const stop = () => app.kill();
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  app.on("exit", (code) => process.exit(code ?? 0));
}

const server = http.createServer((request, response) => {
  const upstream = http.request({ ...APP, method: request.method, path: request.url, headers: { ...request.headers, "accept-encoding": "identity" } }, (answer) => {
    const headers = { ...answer.headers };
    delete headers["x-frame-options"];
    delete headers["strict-transport-security"];
    if (!String(headers["content-type"] ?? "").startsWith("text/html")) {
      response.writeHead(answer.statusCode ?? 502, headers);
      answer.pipe(response);
      return;
    }
    // (a page: <html> marked as the installed app marks it, in the first part of the page as it arrives)
    delete headers["content-length"];
    response.writeHead(answer.statusCode ?? 502, headers);
    let marked = false;
    let held = "";
    answer.setEncoding("utf8");
    answer.on("data", (part) => {
      if (marked) return void response.write(part);
      held += part;
      const at = held.indexOf("<html");
      if (at === -1 && held.length < 8192) return;
      marked = true;
      response.write(at === -1 ? held : `${held.slice(0, at)}<html data-app="1"${held.slice(at + "<html".length)}`);
      held = "";
    });
    answer.on("end", () => {
      if (held) response.write(held);
      response.end();
    });
  });
  upstream.on("error", () => {
    if (!response.headersSent) response.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    response.end("The app is not answering on this computer just now (it may be starting). Try again in a moment.");
  });
  request.pipe(upstream);
});

server.listen(PORT, "127.0.0.1", () => console.log(`The app, as the installed app shows it: http://localhost:${PORT}  (Ctrl+C to stop)`));
