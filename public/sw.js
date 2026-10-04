// Prosophic's service worker: the small program a browser keeps for an installed app. It does one thing: when a page
// is asked for and there is no connection, it shows the "You're offline" page instead of the browser's error.
//
// On purpose it keeps NOTHING else on the device: no pages, no messages, no pictures, no answers from the site. What
// people read here can be private (messages) or taken down later (posts), so none of it is stored by this program.
// Every request goes to the site exactly as it would without it.
//
// (A report written with no connection is kept on the device too, but not by this program and not in its cache: by
// the page itself, in the outbox, src/lib/outbox. That is the reporter's own unsent work, not a copy of anything.)
const CACHE = "prosophic-offline-v6";   // (a new number when offline.html changes, so devices fetch the new one)
const OFFLINE_PAGE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_PAGE, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  // (older versions' copies of the offline page are thrown away)
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith("prosophic-") && name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;   // only whole pages; everything else is left alone
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE_PAGE).then((page) => page ?? Response.error())));
});
