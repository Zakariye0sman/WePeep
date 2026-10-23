// Prosophic's service worker: the small program a browser keeps for an installed app. It does two things: when a page
// is asked for and there is no connection, it shows the "You're offline" page instead of the browser's error; and it
// shows the notifications the site sends to this phone (lib/notifications/push.ts), with the number of things waiting on the app's
// icon, opening the app where a notification leads when it is tapped.
//
// On purpose it keeps NOTHING else on the device: no pages, no messages, no pictures, no answers from the site. What
// people read here can be private (messages) or taken down later (posts), so none of it is stored by this program.
// Every request goes to the site exactly as it would without it.
//
// (A report written with no connection is kept on the device too, but not by this program and not in its cache: by
// the page itself, in the outbox, src/lib/outbox. That is the reporter's own unsent work, not a copy of anything.)
const CACHE = "prosophic-offline-v7";   // (a new number when offline.html changes, so devices fetch the new one)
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

// ---- notifications on the phone (lib/notifications/push.ts): what the site sends is shown as the phone's own notification
self.addEventListener("push", (event) => {
  let note = {};
  try {
    note = event.data ? event.data.json() : {};
  } catch {
    note = {};
  }
  const shown = self.registration.showNotification(typeof note.title === "string" ? note.title : "Prosophic", {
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
