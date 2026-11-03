// What prosophic.com shows while the app is not open: since 29 October 2026 a plain, still page (the owner: "a flat
// normal page with a normal iPhone 14 Pro with the Prosophic logo on it", saying it is coming soon to iOS and Android,
// with the stores' badges). Before it, from 22 October, a coming-soon animation, then a 3D film.
// A small server on the live site's port (scripts/live.mjs starts it in place of the site when SITE_MODE is "soon"):
// the page (coming-soon/page.html), a short privacy page, and the pictures and fonts they use. Every other address
// shows the page. Since 2 November 2026 the page has a waitlist (the owner: "Email Waitlist Form: A single text field
// with a prominent 'Join Waitlist' or 'Get Early Access' call-to-action button"): an address given there is the one
// thing kept, with the day it was given, in waitlist/emails.jsonl on this computer. No cookie is set, and an old copy of
// the app's service worker is let go of.
import { readFileSync } from "node:fs";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * The app's pages on the stores, once it is on them: the badges link there. Until then (empty) they are shown without a
 * link. Change these, then `npm run live:restart`.
 */
export const STORE_LINKS = { appStore: "", googlePlay: "" };

/** The only files served besides the page: where each is, and what it is. */
const FILES = {
  "/logo-512.png": ["public/logo-512.png", "image/png"],
  // (Apple's picture of the iPhone 18 Pro, Black, from its product bezels, at half its size: Apple asks for it as it is)
  "/iphone-18-pro.png": ["scripts/coming-soon/iphone-18-pro.png", "image/png"],
  "/preview.jpg": ["scripts/coming-soon/preview.jpg", "image/jpeg"],
  "/badges/app-store.svg": ["scripts/coming-soon/badges/app-store.svg", "image/svg+xml"],
  "/badges/google-play.png": ["scripts/coming-soon/badges/google-play.png", "image/png"],
  "/fonts/Figtree-Variable.woff2": ["public/fonts/Figtree-Variable.woff2", "font/woff2"],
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

/** The waitlist's form, or what is said in its place once an address is on the list. */
const FORM = `<form class="waitlist" method="post" action="/waitlist">
<label class="sr" for="email">Email address</label>
<div class="field">
<input id="email" name="email" type="email" autocomplete="email" inputmode="email" maxlength="254" placeholder="Your email address" required>
<button type="submit">Join the waitlist</button>
</div>
<input class="trap" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
<p class="note" role="status">{{note}}</p>
</form>`;
const NOTE = 'One email when Prosophic opens, and nothing else. <a href="/privacy">Privacy Policy</a>';
const JOINED = `<p class="joined" role="status"><strong>You're on the list.</strong> We'll email you once, when Prosophic opens.</p>`;

/** What each refusal says, beside the form (the page's script shows the same words without leaving the page). */
export const REFUSED = {
  address: "That doesn't look like an email address. Check it and try again.",
  often: "That's a lot of tries. Wait a few minutes, then try again.",
  full: "The waitlist can't take more addresses just now. Try again later.",
};

const TEMPLATE = readFileSync(here("page.html"), "utf8")
  .replace("{{year}}", () => String(new Date().getFullYear()))
  .replace("<!-- badges -->", () =>
    [badge("apple", "/badges/app-store.svg", "Download on the App Store", STORE_LINKS.appStore), badge("google", "/badges/google-play.png", "Get it on Google Play", STORE_LINKS.googlePlay)].join("\n"),
  );
/** The page: with the waitlist's form (or a refusal beside it), or saying the address is on the list. */
const page = (refused) => TEMPLATE.replace("<!-- waitlist -->", () => (refused === "joined" ? JOINED : FORM.replace("{{note}}", () => (refused ? `<span class="refused">${REFUSED[refused]}</span>` : NOTE))));
export const PAGE = page();
const PAGE_JOINED = page("joined");
const PRIVACY = readFileSync(here("privacy.html"), "utf8");

/** Most addresses the list holds, and the brakes on trying: a few tries from one place in ten minutes, and some an hour from everywhere. */
const LIST_LIMIT = 50_000;
const TRIES = { each: 5, everyone: 600, window: 10 * 60_000, hour: 60 * 60_000 };
const ADDRESS = /^[^\s@<>()[\]\\,;:"]{1,64}@(?=.{4,253}$)[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

/** The waitlist, kept in a file (one address a line, with the day it joined): who is on it is never told to anyone. */
function waitlist(file) {
  let known = null;
  let writing = Promise.resolve();
  const load = async () => {
    if (known) return known;
    known = new Set();
    try {
      for (const line of (await readFile(file, "utf8")).split("\n")) if (line.trim()) known.add(JSON.parse(line).email);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    return known;
  };
  /** Adds an address, once ("full" when the list holds as many as it may). */
  const add = (email) => {
    const done = writing.then(async () => {
      const list = await load();
      if (list.has(email)) return "joined";
      if (list.size >= LIST_LIMIT) return "full";
      await mkdir(path.dirname(file), { recursive: true });
      await appendFile(file, JSON.stringify({ email, joined: new Date().toISOString().slice(0, 10) }) + "\n");
      list.add(email);
      return "joined";
    });
    writing = done.catch(() => {});
    return done;
  };
  return { add };
}

/** The brakes: how often each place (and everyone together) has tried lately. Nothing of it is written down. */
function brakes() {
  const tries = new Map();
  let hour = { from: Date.now(), count: 0 };
  return (from) => {
    const now = Date.now();
    if (now - hour.from > TRIES.hour) hour = { from: now, count: 0 };
    if (tries.size > 10_000) for (const [key, times] of tries) if (now - times.at(-1) > TRIES.window) tries.delete(key);
    const recent = (tries.get(from) ?? []).filter((at) => now - at < TRIES.window);
    tries.set(from, [...recent, now]);
    return recent.length >= TRIES.each || ++hour.count > TRIES.everyone;
  };
}

/** What was sent, up to a small size (null when it is larger). */
function body(request, limit = 2048) {
  return new Promise((done, failed) => {
    let text = "";
    request.setEncoding("utf8");
    request.on("data", (part) => {
      if (text !== null) text = text.length + part.length > limit ? null : text + part;
    });
    request.on("end", () => done(text));
    request.on("error", failed);
  });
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

/**
 * The one address search engines are to show (the owner, 2 November 2026: "fix the SEO so there is only one link"):
 * www. is sent here, the page names it as its own, the sitemap lists it alone, and every other page says noindex.
 */
export const HOME = "https://prosophic.com/";
const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${HOME}</loc></url></urlset>
`;
// (robots.txt lets every address be fetched: a search engine kept out of an old one would never see that it is gone)
const ROBOTS = `User-agent: *\nAllow: /\nSitemap: ${HOME}sitemap.xml\n`;
const NOINDEX = { "X-Robots-Tag": "noindex" };

/**
 * The server, its files read from `root` (this folder), the waitlist kept in `list` (tests give a file of their own).
 */
export function comingSoon(root = process.cwd(), { list = path.join(root, "waitlist", "emails.jsonl") } = {}) {
  const waiting = waitlist(list);
  const braked = brakes();
  return http.createServer(async (request, response) => {
    const address = new URL(request.url ?? "/", "http://localhost");
    const at = address.pathname;
    const reading = request.method === "GET" || request.method === "HEAD";
    const send = (status, type, body, more = {}) => {
      response.writeHead(status, { ...SAFE, "Content-Type": type, ...more });
      response.end(request.method === "HEAD" ? undefined : body);
    };
    // (www.prosophic.com: the same site under one name, so that it is not a second link to the same page)
    const host = (request.headers.host ?? "").toLowerCase();
    if (host.startsWith("www.")) return send(reading ? 301 : 308, "text/plain; charset=utf-8", "", { Location: `https://${host.slice(4)}${request.url ?? "/"}` });
    if (request.method === "POST" && at === "/waitlist") {
      // (the page's script asks for words to show; a browser without it is sent back to the page, which says them)
      const script = (request.headers.accept ?? "").includes("application/json");
      const answer = (status, outcome) =>
        script
          ? send(status, "application/json; charset=utf-8", JSON.stringify(outcome === "joined" ? { joined: true } : { error: REFUSED[outcome] }))
          : outcome === "joined"
            ? send(303, "text/plain; charset=utf-8", "", { Location: "/?joined" })
            : send(status, "text/html; charset=utf-8", page(outcome), { "Cache-Control": "no-store" });
      // (only from the page itself: another site cannot put addresses on the list through a visitor's browser)
      const origin = request.headers.origin;
      if (origin && URL.parse(origin)?.host !== request.headers.host) return send(403, "text/plain; charset=utf-8", "Not from here.");
      const sent = await body(request).catch(() => null);
      if (sent === null) return send(413, "text/plain; charset=utf-8", "Too long.");
      const form = new URLSearchParams(sent);
      if (braked(String(request.headers["cf-connecting-ip"] ?? request.socket.remoteAddress))) return answer(429, "often");
      // (a field people cannot see, filled in: a program, told it worked, and nothing kept)
      if (form.get("website")) return answer(200, "joined");
      const email = (form.get("email") ?? "").trim().toLowerCase();
      if (email.length > 254 || !ADDRESS.test(email)) return answer(400, "address");
      try {
        const outcome = await waiting.add(email);
        return answer(outcome === "full" ? 503 : 200, outcome);
      } catch (error) {
        console.error("[waitlist] an address could not be kept", error);
        return answer(503, "full");
      }
    }
    if (!reading) return send(503, "application/json; charset=utf-8", JSON.stringify({ error: "Prosophic is not open yet." }), { "Retry-After": "86400" });
    if (at === "/") return send(200, "text/html; charset=utf-8", address.searchParams.has("joined") ? PAGE_JOINED : PAGE, { "Cache-Control": "no-cache" });
    if (at === "/privacy") return send(200, "text/html; charset=utf-8", PRIVACY, { "Cache-Control": "no-cache", ...NOINDEX });
    if (at === "/robots.txt") return send(200, "text/plain; charset=utf-8", ROBOTS, { "Cache-Control": "no-cache" });
    if (at === "/sitemap.xml") return send(200, "application/xml; charset=utf-8", SITEMAP, { "Cache-Control": "no-cache" });
    if (at === "/sw.js") return send(200, "application/javascript; charset=utf-8", LET_GO, { "Cache-Control": "no-cache", ...NOINDEX });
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
    return send(410, "text/html; charset=utf-8", PAGE, { "Cache-Control": "no-cache", ...NOINDEX });
  });
}

// (run by itself, as scripts/live.mjs runs it: on the live site's port, answering only this computer, where the tunnel
// reaches it)
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.LIVE_PORT) || 3200;
  comingSoon().listen(port, "127.0.0.1", () => console.log(`Coming soon: http://127.0.0.1:${port} (what prosophic.com shows now)`));
}
