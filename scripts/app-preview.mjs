// A look at the app from this computer (the owner, 18 October 2026: "open the mobile app in vscode on the right side
// panel"): http://localhost:3400 shows the app as the installed app shows it, in VS Code's Simple Browser
// (Ctrl+Shift+P, "Simple Browser: Show") or any browser on this computer. It is a small go-between in front of the app:
// every page is the app's own, with two changes made on the way, for this computer only. Each page is marked as the app
// (data-app on <html>, which the installed app sets for itself: src/lib/site/app.ts, APP_BOOT), and the header that keeps the
// site out of other pages' frames is left off, since the Simple Browser shows a page in a frame. It answers this
// computer only.
//
// The app it shows is the live site (port 3200), except while prosophic.com shows only the coming-soon page (SITE_MODE
// "soon" in .env.production.local; the owner, 22 October 2026: the app "only on this PC"). Then the live build is
// started here, for this computer alone (port 3201), with the live database and uploads, and stops with the preview.
// It is seen signed out: Google sends a sign-in back to prosophic.com, so signing in is not offered. Notifications to
// phones and the daily copies are off in it.
//
// In a browser's own tab it is a phone (the owner, 22 October 2026: "on the localhost it should show a phone sized app
// and most of the page being ... blank"): the tab is a blank page with the app in a phone-sized frame in its middle, and
// the tab's address follows the page the app is on, so a reload comes back to it. What the frame asks for, and what
// VS Code's Simple Browser asks for (it shows a page in a frame of its own, in a side panel already the width of a
// phone), is the app itself. (While nothing answers here, the app's service worker shows its "You're offline" page.)
//
//   npm run app:preview      (Ctrl+C to stop)
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import http from "node:http";

import { liveSettings } from "./live-settings.mjs";
import { ensureLocal } from "./local-db.mjs";

const PORT = Number(process.env.APP_PREVIEW_PORT) || 3400;
const settings = liveSettings();
const SOON = settings.SITE_MODE === "soon";
const APP = { host: "127.0.0.1", port: SOON ? 3201 : Number(process.env.LIVE_PORT) || 3200 };

if (SOON) {
  if (!existsSync(".next-live/BUILD_ID")) {
    console.error("The app has not been built yet: npm run live:build, then npm run live:restart");
    process.exit(1);
  }
  // (the live database, when it is the one on this computer and not already running: started with the app, stopped with it)
  const stopDatabase = await ensureLocal(settings.DATABASE_URL);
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
  app.on("exit", async (code) => {
    await stopDatabase();
    process.exit(code ?? 0);
  });
}

/** The tab's page: blank, with the app in a phone-sized frame, at the address asked for (`at`, a path). */
function phone(at) {
  const where = at.replace(/[&"<>]/g, (character) => `&#${character.charCodeAt(0)};`);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prosophic</title><link rel="icon" href="/favicon.ico">
<style>
  html, body { height: 100%; margin: 0; }
  body { display: flex; align-items: center; justify-content: center; background: #ffffff; }
  /* (a phone's width, 390 pixels inside the frame; as tall as the window allows, up to a phone's 844) */
  .phone { width: 410px; height: min(864px, calc(100vh - 48px)); max-width: calc(100vw - 32px); box-sizing: border-box; border: 10px solid #16130f; border-radius: 52px; overflow: hidden; background: #16130f; box-shadow: 0 24px 64px rgb(0 0 0 / 0.16); }
  .phone iframe { display: block; width: 100%; height: 100%; border: 0; border-radius: 42px; background: #f7f2e7; }
  @media (prefers-color-scheme: dark) { body { background: #0c0b0a; } .phone { border-color: #2a2622; background: #2a2622; box-shadow: none; } }
  /* (a window as narrow as a phone is the phone) */
  @media (max-width: 500px) { .phone { height: 100%; width: 100%; max-width: none; border: 0; border-radius: 0; box-shadow: none; } .phone iframe { border-radius: 0; } }
</style></head>
<body><div class="phone"><iframe src="${where}" title="Prosophic" allow="camera; microphone; geolocation; clipboard-write; web-share; autoplay; fullscreen"></iframe></div>
<script>
  // (the tab's address and title follow the app's page, so a reload comes back to it)
  const frame = document.querySelector("iframe");
  setInterval(() => {
    try {
      const at = frame.contentWindow.location;
      const path = at.pathname + at.search + at.hash;
      if (at.origin === location.origin && path !== location.pathname + location.search + location.hash) history.replaceState(null, "", path);
      const title = frame.contentDocument && frame.contentDocument.title;
      if (title && title !== document.title) document.title = title;
    } catch {}
  }, 300);
</script>
</body></html>`;
}

const server = http.createServer((request, response) => {
  // (a page opened in a browser's own tab: the phone, with the app in it)
  if (request.method === "GET" && request.headers["sec-fetch-dest"] === "document") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    response.end(phone(request.url ?? "/"));
    return;
  }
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

server.listen(PORT, "127.0.0.1", () => console.log(`The app, as the installed app shows it, on a phone: http://localhost:${PORT}  (Ctrl+C to stop)`));
