// WePeep's service worker: the small program a browser keeps for an installed app. It does two things: when a page
// is asked for and there is no connection, it shows the copy of it kept on this device if it is a post the person saved,
// and otherwise the "You're offline" page instead of the browser's error; and it shows the notifications the site sends
// to this phone (lib/notifications/push.ts), with the number of things waiting on the app's icon, opening the app where a
// notification leads when it is tapped.
//
// It keeps nothing itself but the offline page. The copies of saved posts (each one's page, styles and pictures) are put
// in SAVED by the app's own pages while the person is signed in (components/posts/offline-saved.tsx; the owner, 6
// November 2026, as Apple News, Google News and Pocket have it): public posts they saved, and nothing else, taken out
// when they unsave one, when it is taken down, and when they sign out. Messages are never kept. Every request goes to the
// site exactly as it would without this program; a copy is only used when there is no connection.
//
// (A report written with no connection is kept on the device too, but not by this program and not in its cache: by
// the page itself, in the outbox, src/lib/outbox. That is the reporter's own unsent work, not a copy of anything.)
const CACHE = "wepeop-offline-v9";   // (a new number when offline.html changes, so devices fetch the new one)
const OFFLINE_PAGE = "/offline.html";
/** The copies of saved posts (lib/site/index.ts SAVED_CACHE): kept by the pages, only read here. */
const SAVED = "wepeop-saved";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_PAGE, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  // (every other copy this program made is thrown away: older versions' offline pages, and those kept before the app's
  // name changed on 7 November 2026)
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE && name !== SAVED).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode === "navigate") {
    // (a whole page: the site's; with no connection, a saved post's copy, or the offline page)
    event.respondWith(fetch(request).catch(() => kept(new URL(request.url).pathname).then((page) => page ?? caches.match(OFFLINE_PAGE)).then((page) => page ?? Response.error())));
    return;
  }
  // a saved post's own styles and pictures, when there is no connection; everything else is left alone (a video above
  // all: it comes in parts, and is never kept)
  if (request.method !== "GET" || (request.destination !== "style" && request.destination !== "image")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !(url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/media/"))) return;
  event.respondWith(fetch(request).catch(() => kept(url.pathname).then((file) => file ?? Response.error())));
});

/** What the pages kept of a saved post, at that address: its page, or one of its files. */
function kept(address) {
  return caches.open(SAVED).then((saved) => saved.match(address));
}

// ---- notifications on the phone (lib/notifications/push.ts): what the site sends is shown as the phone's own notification
self.addEventListener("push", (event) => {
  let note = {};
  try {
    note = event.data ? event.data.json() : {};
  } catch {
    note = {};
  }
  const shown = self.registration.showNotification(typeof note.title === "string" ? note.title : "WePeep", {
    body: typeof note.body === "string" ? note.body : "",
    icon: "/icons/icon-192.png",
    badge: "/icons/monochrome-512.png",   // (the small one in the phone's status bar: the logo's shape alone)
    tag: typeof note.tag === "string" ? note.tag : undefined,
    data: { url: typeof note.url === "string" && note.url.startsWith("/") && !note.url.startsWith("//") ? note.url : "/" },
  });
  // the number of things waiting, on the app's icon (where the phone shows one)
  const counted =
    typeof note.badge === "number" && "setAppBadge" in self.navigator
      ? (note.badge > 0 ? self.navigator.setAppBadge(note.badge) : self.navigator.clearAppBadge()).catch(() => undefined)
      : Promise.resolve();
  event.waitUntil(Promise.all([shown, counted]));
});

// a notification tapped: the app opened (or brought forward) where it leads
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url.startsWith(self.location.origin));
      if (open) return open.focus().then((client) => (client && "navigate" in client ? client.navigate(url) : undefined));
      return self.clients.openWindow(url);
    }),
  );
});

// the browser gave this phone a new address: the site is told it, for the same person
self.addEventListener("pushsubscriptionchange", (event) => {
  const key = event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey;
  if (!key) return;
  event.waitUntil(
    self.registration.pushManager
      .subscribe({ userVisibleOnly: true, applicationServerKey: key })
      .then((fresh) => fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fresh) }))
      .catch(() => undefined),
  );
});
