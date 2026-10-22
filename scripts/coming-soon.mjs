// What prosophic.com shows while the site is not open (the owner, 22 October 2026: "turn off the website ... when
// someone searches it up it should only show a theatrical animation with the logo and a text that says coming soon").
// A small server on the live site's port (scripts/live.mjs starts it in place of the site when SITE_MODE is "soon"):
// one page, with the logo and the name drawn out of it as the app opens (the same pictures, public/wordmark-*.png),
// under a light coming up, then "Coming soon". Every other address shows the same page. Nothing is stored, no cookie is
// set, and an old copy of the app's service worker on someone's phone is let go of (/sw.js, and the page itself).
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** The only files served besides the page: where each is, and what it is. */
const FILES = {
  "/wordmark-mark.png": ["public/wordmark-mark.png", "image/png"],
  "/wordmark-name.png": ["public/wordmark-name.png", "image/png"],
  "/logo-512.png": ["public/logo-512.png", "image/png"],
  "/fonts/JetBrainsMono-Variable.woff2": ["public/fonts/JetBrainsMono-Variable.woff2", "font/woff2"],
  "/favicon.ico": ["src/app/favicon.ico", "image/x-icon"],
  "/icon.png": ["src/app/icon.png", "image/png"],
  "/apple-icon.png": ["src/app/apple-icon.png", "image/png"],
};

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Prosophic · Coming soon</title>
<meta name="description" content="Prosophic: reports from where people live, where every claim carries its evidence. Coming soon.">
<meta property="og:title" content="Prosophic · Coming soon">
<meta property="og:description" content="Reports from where people live, where every claim carries its evidence. Coming soon.">
<meta property="og:image" content="https://prosophic.com/logo-512.png">
<meta property="og:type" content="website">
<meta name="theme-color" content="#f7f2e7">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/icon.png" type="image/png">
<link rel="apple-touch-icon" href="/apple-icon.png">
<link rel="preload" href="/wordmark-mark.png" as="image">
<link rel="preload" href="/wordmark-name.png" as="image">
<style>
@font-face { font-family: "JetBrains Mono"; font-weight: 100 800; font-display: swap; src: url(/fonts/JetBrainsMono-Variable.woff2) format("woff2"); }
:root { --paper: #f7f2e7; --night: #14120f; --ink-soft: #57503f; --brand: #038245; --w: min(78vw, 34rem); }
html, body { height: 100%; margin: 0; }
body { background: var(--paper); overflow: hidden; }
/* the stage: dark at first, a light opening on the middle of it, then the lights coming up (and the light, no longer
   needed, going: left on the paper it would show as faint rings) */
.stage { position: fixed; inset: 0; display: grid; place-content: center; justify-items: center; gap: 2.4rem; background: var(--paper); animation: lights 1.3s ease-in-out 1.8s both; }
.light { position: absolute; inset: -25%; pointer-events: none; background: radial-gradient(closest-side, rgba(247, 242, 231, 0.96), rgba(247, 242, 231, 0.5) 46%, rgba(247, 242, 231, 0) 74%); animation: spot 1.5s cubic-bezier(0.2, 0.7, 0.2, 1) 0.1s both, gone 1.3s ease-in-out 1.8s forwards; }
/* the name: the logo first, alone and large, then the letters coming out of it as the name moves to the middle */
.name { position: relative; display: flex; width: var(--w); aspect-ratio: 1200 / 243; margin: 0; animation: to-middle 0.95s cubic-bezier(0.65, 0, 0.35, 1) 1.35s both; }
.mark, .mark > span, .letters, .letters > span { display: block; height: 100%; flex: none; }
.mark { position: relative; z-index: 1; width: 17.33%; animation: settle 0.95s cubic-bezier(0.65, 0, 0.35, 1) 1.35s both; }
.mark > span { width: 100%; background: url(/wordmark-mark.png) left top / 100% 100% no-repeat; animation: arrive 1.05s cubic-bezier(0.2, 0.7, 0.2, 1) 0.25s both, breathe 4.8s ease-in-out 3.8s infinite; }
.letters { width: 82.67%; overflow: hidden; }
.letters > span { width: 100%; background: url(/wordmark-name.png) left top / 100% 100% no-repeat; animation: out 0.95s cubic-bezier(0.65, 0, 0.35, 1) 1.35s both; }
.soon { margin: 0; padding-left: 0.42em; font: 600 0.95rem/1 "JetBrains Mono", ui-monospace, "Cascadia Mono", Menlo, monospace; letter-spacing: 0.42em; text-transform: uppercase; color: var(--ink-soft); animation: soon 1.1s cubic-bezier(0.2, 0.7, 0.2, 1) 2.5s both; }
.line { display: block; width: min(40vw, 9rem); height: 2px; border-radius: 2px; background: var(--brand); animation: draw 0.9s cubic-bezier(0.2, 0.7, 0.2, 1) 3.1s both; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@keyframes lights { from { background: var(--night); } }
@keyframes spot { from { transform: scale(0); opacity: 0; } }
@keyframes gone { to { opacity: 0; } }
@keyframes to-middle { from { transform: translateX(calc(var(--w) * 0.416)); } }
@keyframes settle { from { transform: scale(1.6); } }
@keyframes arrive { from { opacity: 0; transform: scale(1.5); filter: blur(14px); } }
@keyframes breathe { 50% { filter: drop-shadow(0 0 1.1rem rgba(3, 130, 69, 0.35)); } }
@keyframes out { from { transform: translateX(-100%); } }
@keyframes soon { from { opacity: 0; letter-spacing: 1.1em; filter: blur(6px); } }
@keyframes draw { from { transform: scaleX(0); } }
/* (a device that asks for less motion: the last moment, at once) */
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; } }
</style>
</head>
<body>
<main class="stage">
<div class="light" aria-hidden="true"></div>
<h1 class="name"><span class="mark" aria-hidden="true"><span></span></span><span class="letters" aria-hidden="true"><span></span></span><span class="sr">Prosophic</span></h1>
<p class="soon">Coming soon</p>
<span class="line" aria-hidden="true"></span>
</main>
<script>
// (an old address, from a link or a search: the address bar shows the site's own)
try { if (location.pathname !== "/") history.replaceState(null, "", "/"); } catch (e) {}
// (a copy of the app's service worker left on this device is let go of, with what it kept)
try { navigator.serviceWorker && navigator.serviceWorker.getRegistrations().then(function (all) { all.forEach(function (one) { one.unregister(); }); }); } catch (e) {}
try { window.caches && caches.keys().then(function (keys) { keys.forEach(function (key) { caches.delete(key); }); }); } catch (e) {}
</script>
</body>
</html>
`;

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
