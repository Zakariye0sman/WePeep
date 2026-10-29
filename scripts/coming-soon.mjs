// What prosophic.com shows while the app is not open: since 24 October 2026 a film in 3D (the owner's brief: a dark
// stage, a spotlight, a forest at sunrise, leaves turning into newspaper, a vortex, a burst, and an iPhone 11 rising with
// the logo on its screen, then "Coming Soon to iOS and Android" with the App Store and Google Play badges).
// A small server on the live site's port (scripts/live.mjs starts it in place of the site when SITE_MODE is "soon"):
// the page (coming-soon/page.html), its film (coming-soon/stage.js and sound.js, bundled here with the parts of Three.js
// they use), a short privacy page, and the pictures and fonts they use. Every other address shows the page. Nothing is
// stored, no cookie is set, and an old copy of the app's service worker on someone's phone is let go of.
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * The app's pages on the stores, once it is on them: the badges link there. Until then (empty) they are shown without a
 * link. Change these, then `npm run live:restart`.
 */
export const STORE_LINKS = { appStore: "", googlePlay: "" };

/** The only files served besides the page: where each is, and what it is. */
const FILES = {
  "/logo-512.png": ["public/logo-512.png", "image/png"],
  "/preview.jpg": ["scripts/coming-soon/preview.jpg", "image/jpeg"],
  "/badges/app-store.svg": ["scripts/coming-soon/badges/app-store.svg", "image/svg+xml"],
  "/badges/google-play.png": ["scripts/coming-soon/badges/google-play.png", "image/png"],
  "/fonts/Fraunces-Variable.woff2": ["public/fonts/Fraunces-Variable.woff2", "font/woff2"],
  "/fonts/Inter-Variable.woff2": ["public/fonts/Inter-Variable.woff2", "font/woff2"],
  "/favicon.ico": ["src/app/favicon.ico", "image/x-icon"],
  "/icon.png": ["src/app/icon.png", "image/png"],
  "/apple-icon.png": ["src/app/apple-icon.png", "image/png"],
};

const here = (name) => new URL(`./coming-soon/${name}`, import.meta.url);
const escape = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/** A badge: the store's own picture, a link to the app there once there is one. */
function badge(kind, src, alt, link) {
  const picture = `<img src="${src}" alt="${alt}" width="${kind === "google" ? 646 : 120}" height="${kind === "google" ? 250 : 40}">`;
  return link ? `<a class="badge ${kind}" href="${escape(link)}" rel="noopener">${picture}</a>` : `<span class="badge ${kind}">${picture}</span>`;
}

/** The page, with the year and the badges. */
export const PAGE = readFileSync(here("page.html"), "utf8")
  .replace("{{year}}", () => String(new Date().getFullYear()))
  .replace("<!-- badges -->", () =>
    [badge("apple", "/badges/app-store.svg", "Download on the App Store", STORE_LINKS.appStore), badge("google", "/badges/google-play.png", "Get it on Google Play", STORE_LINKS.googlePlay)].join("\n"),
  );
const PRIVACY = readFileSync(here("privacy.html"), "utf8");

/** The film, bundled once (minified, with Three.js's licence kept at its end), when it is first asked for. */
let film = null;
export function bundleFilm() {
  film ??= import("esbuild")
    .then(({ build }) => build({ entryPoints: [fileURLToPath(here("stage.js"))], bundle: true, minify: true, format: "esm", target: "es2020", legalComments: "eof", write: false, logLevel: "silent" }))
    .then((done) => Buffer.from(done.outputFiles[0].contents))
    .catch((error) => {
      film = null;   // (tried again when next asked for)
      throw error;
    });
  return film;
}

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
  bundleFilm().catch(() => {});   // (put together now, not when the first visitor asks: it takes a few seconds)
  return http.createServer(async (request, response) => {
    const at = new URL(request.url ?? "/", "http://localhost").pathname;
    const reading = request.method === "GET" || request.method === "HEAD";
    const send = (status, type, body, more = {}) => {
      response.writeHead(status, { ...SAFE, "Content-Type": type, ...more });
      response.end(request.method === "HEAD" ? undefined : body);
    };
    if (!reading) return send(503, "application/json; charset=utf-8", JSON.stringify({ error: "Prosophic is not open yet." }), { "Retry-After": "86400" });
    if (at === "/") return send(200, "text/html; charset=utf-8", PAGE, { "Cache-Control": "no-cache" });
    if (at === "/stage.js") {
      try {
        return send(200, "text/javascript; charset=utf-8", await bundleFilm(), { "Cache-Control": "no-cache" });
      } catch {
        return send(500, "text/plain; charset=utf-8", "The film could not be put together.");
      }
    }
    if (at === "/privacy") return send(200, "text/html; charset=utf-8", PRIVACY, { "Cache-Control": "no-cache" });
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
