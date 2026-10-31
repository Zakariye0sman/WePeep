// Prosophic as an app: the site installed on a phone or a computer, where it has its own icon and opens in its own
// window (docs/decisions/app-plan.md). What is here is shared by the manifest (app/manifest.ts), "share to Prosophic" from another app,
// and the link between this site and the Android app when there is one.

export const APP_NAME = "Prosophic";
/** The colours a phone shows while the app opens, and around it: the site's cream paper. */
export const APP_BACKGROUND = "#f7f2e7";

/** Query names the manifest's share target sends to /new. Another app's "share" gives a title, some text and
 *  (sometimes) a web address; many give the address inside the text. */
export const SHARE_PARAMS = { title: "title", text: "text", url: "link" } as const;

// ---------------------------------------------------------------- the app's own look
//
// The app is made for phones, and for now only for phones: there is no laptop or tablet layout of it (the owner's
// decision, 3 October 2026). Installed on a computer anyway, it is the phone's layout in a phone-shaped window.
//
// Opened as the installed app, Prosophic must look like an app and not like a website in a window: tabs at the bottom
// (the website's row of links is gone), a bar at the top with the screen's name and a back arrow, no website footer
// (its links are on the "You" screen). In a browser tab nothing changes. The page is told which it is before it is
// drawn (APP_BOOT puts data-app on <html>), and everything else is CSS: the `app:` variant in globals.css. The same
// HTML is sent either way, so nothing flashes and nothing has to be worked out twice.

/**
 * What the app used to remember on a device once its introduction had been seen. There is no introduction any more
 * (the owner took out its five screens on 4 October 2026); the name is kept only so that what an earlier version left
 * on a device can be removed (components/shell/app-install.tsx).
 */
export const OLD_INTRO_KEY = "prosophic.intro";

/**
 * What the app notes, until it is closed, once its opening has been shown (components/shell/app-opening.tsx: the logo, the
 * name drawn out of it, the app; the owner asked for it on 10 October 2026). Kept in the browser's storage for the
 * one visit (sessionStorage), so the opening is shown once each time the app is opened and not at every page.
 */
export const OPENING_KEY = "prosophic.opened";

/**
 * What the website used to remember on a device once the line across the top ("Get the app") had been put away.
 * That line is gone (the bar says it once); the name is kept only so that what it left on a device can be removed.
 */
export const OLD_APP_BANNER_KEY = "prosophic.app-banner";

/**
 * Run before the page is drawn (app/layout.tsx). It marks the page when it is running as the installed app
 * (data-app), and when the app has just been opened (data-opening: the opening is shown, once until the app is closed,
 * and never to someone whose device asks for less motion).
 */
export const APP_BOOT = `(function(){try{var d=document.documentElement,a=navigator.standalone===true,m=["standalone","fullscreen","minimal-ui","window-controls-overlay"];for(var i=0;i<m.length&&!a;i++)a=window.matchMedia("(display-mode: "+m[i]+")").matches;if(a){d.dataset.app="1";try{if(!sessionStorage.getItem(${JSON.stringify(OPENING_KEY)})&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches)d.dataset.opening="1";sessionStorage.setItem(${JSON.stringify(OPENING_KEY)},"1")}catch(e){}}}catch(e){}})();`;

// ---------------------------------------------------------------- what is in the app only
//
// The website is for looking around; signing in and everything a person does is in the app (the owner's decision,
// 4 October 2026). These are the parts of the site that are for acting: on the website each is replaced by a line
// saying it is in the app (components/shell/app-only.tsx).
const APP_ONLY = ["/signin", "/welcome", "/new", "/capture", "/inbox", "/stories", "/messages", "/notifications", "/settings", "/outbox", "/feedback", "/moderation", "/verify", "/board", "/you", "/saved", "/ask"];

/** Whether a page is for acting (in the app only), not for reading. */
export function isAppOnly(path: string): boolean {
  if (/^\/post\/[^/]+\/edit$/.test(path)) return true;
  return APP_ONLY.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** Where the app's round button goes: the camera (components/camera/capture.tsx). The app itself opens on Home. */
export const CAPTURE = "/capture";

/** The Inbox: messages and notifications, under one tab (the owner, 22 October 2026). */
export const INBOX = "/inbox";

/**
 * The app's tabs, in order: pictures only, no words under them (the owner, 22 October 2026). The one in the middle is
 * the thing to do, not a place: report something. It opens the camera; a written report is one tap from there. Since
 * 22 October 2026 (the owner): Discover where Clips was (clips are opened from Home), the Inbox where News was (the
 * News page is gone: newsroom stories are in Home's feed), and "You" at the lower right, where the bar at the top had
 * it. Each keeps its name, for a screen reader and for the finger held on it.
 */
export const APP_TABS = [
  { href: "/", label: "Home" },
  { href: "/discover", label: "Discover" },
  { href: CAPTURE, label: "Report something" },
  { href: INBOX, label: "Inbox" },
  { href: "/you", label: "You" },
] as const;

/** Pages that belong to a tab without being under its address: what is opened from it. */
const UNDER: Record<string, string[]> = {
  "/": ["/clips"],
  [INBOX]: ["/messages", "/notifications", "/stories"],
  "/you": ["/settings", "/saved", "/outbox"],
};

/** The tab a page belongs to (the one lit in the bar), or null for a page that belongs to none. */
export function appTabFor(path: string): string | null {
  const within = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
  if (path === "/") return "/";
  for (const { href } of APP_TABS) {
    if ((href !== "/" && within(href)) || (UNDER[href] ?? []).some(within)) return href;
  }
  return null;
}

/** The screens at the top of the app. The bar shows the logo on these; on every other screen it shows a back arrow. */
export function isAppRoot(path: string): boolean {
  return path === "/" || path === "/discover" || path === INBOX || path === "/you";
}

const APP_TITLES: Record<string, string> = {
  "/": "",   // (Home: the logo alone. The owner asked for the name to go.)
  "/clips": "",   // (a screen of its own, with its own bar: components/clips/clip-feed.tsx)
  "/capture": "",
  [INBOX]: "",   // (its own bar: the Inbox's title in the middle, app/inbox/page.tsx)
  "/discover": "Discover",
  "/new": "",
  "/messages": "Messages",
  "/messages/new": "",
  "/notifications": "Notifications",
  "/search": "Search",
  "/you": "You",
  "/settings": "Settings",
  "/saved": "Saved posts",
};

/**
 * The name shown in the app's top bar: the screen's own for the main ones (none on Home); otherwise the page's title
 * as the browser has it, without the " - Prosophic" every page's title ends in. Never the app's own name: a page with
 * no title of its own shows none.
 */
export function appTitle(path: string, pageTitle = ""): string {
  const own = APP_TITLES[path];
  if (own !== undefined) return own;
  // (a post says its own words right under the bar, its headline or its text: the bar does not say them first)
  if (path.startsWith("/post/")) return "";
  const title = pageTitle.replace(/\s+-\s+Prosophic$/, "").trim();
  return title === APP_NAME ? "" : title;
}

/**
 * What the top bar says on a screen: its name (appTitle), unless the page already says it in its own large heading
 * (a post, Messages, Notifications, Search...), where it would be said twice. `pageHeading`: the heading the page
 * shows, if any.
 */
export function barTitle(path: string, pageTitle: string, pageHeading: string): string {
  const title = appTitle(path, pageTitle);
  const plain = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
  return title && plain(title) === plain(pageHeading) ? "" : title;
}

/**
 * The address to open on a phone to get the app, for a computer to show as a code to scan: this site's "Get the app"
 * page. Null where a phone could not use it: an address only this computer can reach, or one that is not https (a
 * phone installs an app only from an https address).
 */
export function phoneAddress(origin: string | null | undefined): string | null {
  try {
    const url = new URL(origin ?? "");
    const host = url.hostname;
    if (url.protocol !== "https:" || host === "localhost" || host === "[::1]" || /^127\./.test(host) || host.endsWith(".local")) return null;
    return `${url.origin}/app`;
  } catch {
    return null;
  }
}

export function isWebAddress(value: string): boolean {
  if (!value || value.length > 2000) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * The story someone is writing about, from "Discuss this story" on a newsroom's story or from another app's share: its
 * address and a title. The address is `link` when that is one, otherwise the first web address in `text`. Null when
 * there is no address. Taken as plain text and nothing more.
 */
export function sharedStory(sent: { link?: string; title?: string; text?: string }): { url: string; title: string } | null {
  const link = (sent.link ?? "").trim();
  const written = /https?:\/\/[^\s<>"']+/i.exec(sent.text ?? "")?.[0] ?? "";
  const inText = written.replace(/[),.;!?]+$/, "");   // (without the full stop that ended the sentence it was in)
  const url = isWebAddress(link) ? link : isWebAddress(inText) ? inText : "";
  if (!url) return null;
  // (a title, or the shared text without its address, or the address itself)
  const words = (sent.title ?? "").trim() || (sent.text ?? "").replace(written, "").replace(/\s+/g, " ").trim();
  return { url, title: words.slice(0, 200) || url };
}

/**
 * What /.well-known/assetlinks.json says: that the Android app (its package name and the fingerprint of the key it is
 * signed with) may open this site's links as the app, with no browser bar. Empty until there is an Android app
 * (ANDROID_APP_PACKAGE and ANDROID_APP_SHA256, the latter one or more fingerprints separated by commas).
 */
export function assetLinks(env: NodeJS.ProcessEnv = process.env): unknown[] {
  const packageName = (env.ANDROID_APP_PACKAGE ?? "").trim();
  const fingerprints = (env.ANDROID_APP_SHA256 ?? "")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter((value) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(value));
  if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(packageName) || fingerprints.length === 0) return [];
  return [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: packageName, sha256_cert_fingerprints: fingerprints } }];
}
