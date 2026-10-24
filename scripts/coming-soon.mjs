// What prosophic.com shows while the site is not open (the owner, 22 October 2026: "turn off the website ... when
// someone searches it up it should only show a theatrical animation with the logo and a text that says coming soon";
// and 23 October 2026, the opening it shows now: a forest at night, the sun coming up, leaves blown down that turn into
// old newspaper, flock, and fall as seeds of light, from which a sprout grows into a phone filling with reports).
// A small server on the live site's port (scripts/live.mjs starts it in place of the site when SITE_MODE is "soon"):
// one page (coming-soon/page.html, with its scenery drawn by coming-soon/scenery.mjs), the pictures and fonts it uses.
// Every other address shows the same page. Nothing is stored, no cookie is set, and an old copy of the app's service
// worker on someone's phone is let go of (/sw.js, and the page itself).
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { foreLayers, landLayers, MEADOW_EDGE, skyLayers, SPROUT, VIEW } from "./coming-soon/scenery.mjs";

/** The only files served besides the page: where each is, and what it is. */
const FILES = {
  "/wordmark.png": ["public/wordmark.png", "image/png"],
  "/wordmark-mark.png": ["public/wordmark-mark.png", "image/png"],
  "/logo-512.png": ["public/logo-512.png", "image/png"],
  "/fonts/Fraunces-Variable.woff2": ["public/fonts/Fraunces-Variable.woff2", "font/woff2"],
  "/fonts/Inter-Variable.woff2": ["public/fonts/Inter-Variable.woff2", "font/woff2"],
  "/favicon.ico": ["src/app/favicon.ico", "image/x-icon"],
  "/icon.png": ["src/app/icon.png", "image/png"],
  "/apple-icon.png": ["src/app/apple-icon.png", "image/png"],
};

/** The page, its scenery drawn in (the same each time). */
export const PAGE = readFileSync(new URL("./coming-soon/page.html", import.meta.url), "utf8")
  .replace("<!-- sky -->", () => skyLayers())
  .replace("<!-- land -->", () => landLayers())
  .replace("<!-- fore -->", () => foreLayers())
  .replace("/* scene */", () => JSON.stringify({ width: VIEW.width, height: VIEW.height, sproutX: SPROUT.x, sproutY: SPROUT.y, meadowY: MEADOW_EDGE }));

/** A service worker that only lets itself go, with what an earlier one kept (an installed copy of the app updates to it). */
const LET_GO = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) await caches.delete(key);
  await self.registration.unregister();
  for (const client of await self.clients.matchAll({ type: "window" })) client.navigate(client.url);
})()));
`;

const SAFE = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000",
};

/** The server, its files read from `root` (this folder). */
export function comingSoon(root = process.cwd()) {
  return http.createServer(async (request, response) => {
    const at = new URL(request.url ?? "/", "http://localhost").pathname;
    const reading = request.method === "GET" || request.method === "HEAD";
    const send = (status, type, body, more = {}) => {
      response.writeHead(status, { ...SAFE, "Content-Type": type, ...more });
      response.end(request.method === "HEAD" ? undefined : body);
    };
    if (!reading) return send(503, "application/json; charset=utf-8", JSON.stringify({ error: "Prosophic is not open yet." }), { "Retry-After": "86400" });
    if (at === "/") return send(200, "text/html; charset=utf-8", PAGE, { "Cache-Control": "no-cache" });
    if (at === "/robots.txt") return send(200, "text/plain; charset=utf-8", "User-agent: *\nAllow: /\n", { "Cache-Control": "no-cache" });
    if (at === "/sw.js") return send(200, "application/javascript; charset=utf-8", LET_GO, { "Cache-Control": "no-cache" });
    const file = FILES[at];
    if (file) {
      try {
        return send(200, file[1], await readFile(path.join(root, file[0])), { "Cache-Control": "public, max-age=86400" });
      } catch {
        return send(404, "text/plain; charset=utf-8", "Not here.");
      }
    }
    // (any other address, an old link or one a search engine kept: the same page, saying that what was there is gone,
    // so that search engines drop it rather than keep showing it)
    return send(410, "text/html; charset=utf-8", PAGE, { "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" });
  });
}

// (run by itself, as scripts/live.mjs runs it: on the live site's port, answering only this computer, where the tunnel
// reaches it)
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.LIVE_PORT) || 3200;
  comingSoon().listen(port, "127.0.0.1", () => console.log(`Coming soon: http://127.0.0.1:${port} (what prosophic.com shows now)`));
}
