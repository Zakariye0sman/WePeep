// Who runs WePeep, and the terms people agree to. The policy pages (/terms, /privacy, /cookies) read these, so a
// fact is stated in one place.
//
// The operator's own name is not shown on these pages: they say "the person who runs WePeep" and give the site's
// address to write to, never a personal inbox.

export const CONTACT_EMAIL = "contact@prosophic.com";
export const OPERATOR_COUNTRY = "United States";
/** The US state whose law governs the Terms. Null until it is decided; the Terms then name the country only. */
export const GOVERNING_STATE: string | null = null;
/**
 * Where the site's server is: the Privacy Policy says so plainly. (Since 4 October 2026 the site is served from a
 * computer run by the person who runs WePeep, in the United States, with Cloudflare in front. Change this when the
 * site moves to a server somewhere else.)
 */
export const DATA_LOCATION: string | null = "the United States";

/**
 * The Terms of Service and Privacy Policy in force, by the date they took effect. A person's account records which
 * version they agreed to. Change this date whenever either document changes in a way that matters.
 */
export const TERMS_VERSION = "2026-11-05";

/** How long someone stays signed in (src/auth.ts uses the same number). */
export const SESSION_DAYS = 30;
/** How long an emailed sign-in link works (src/auth.ts uses the same number). */
export const SIGNIN_LINK_MINUTES = 15;

/** What the cookie notice remembers in the browser once it has been read. */
export const COOKIE_NOTICE_KEY = "wepeop.cookie-notice";
/** Set for a day on someone too young to join, so that the form is not tried again with another year (app/welcome/page.tsx). */
export const TOO_YOUNG_COOKIE = "wepeop.too-young";
/** What the cream-or-dark button remembers in the browser. */
export const THEME_KEY = "wepeop.theme";
/** What the app remembers in the browser when taps felt in the hand are switched off (components/shell/haptics.ts). */
export const HAPTICS_KEY = "wepeop.haptics";
/** What this device remembers of the latest searches made on it (components/search/recent-searches.tsx). */
export const SEARCHES_KEY = "wepeop.searches";
/** The size of the words on this device (Settings, "Appearance"), and whether videos play by themselves on it. */
export const TEXT_SIZE_KEY = "wepeop.text-size";
export const AUTOPLAY_KEY = "wepeop.autoplay";
/**
 * Calm mode, on this device (the owner's spec, 29 October 2026: "Calm mode: text and photo summaries, no autoplay, and
 * blurred graphic content by default, for people who want news without being overwhelmed"): components/settings/calm.tsx.
 */
export const CALM_KEY = "wepeop.calm";
/**
 * Copies of the posts someone saved, to read with no connection (components/posts/offline-saved.tsx): the device's cache
 * of that name, which the service worker reads (public/sw.js) and the offline page lists (public/offline.html, from the
 * index kept at SAVED_INDEX). The latest SAVED_OFFLINE_MAX saved.
 */
export const SAVED_CACHE = "wepeop-saved";
export const SAVED_INDEX = "/offline/saved.json";
export const SAVED_OFFLINE_MAX = 40;
/** The compact feed, headlines only, on this device (components/feed/compact.tsx): "on" when chosen. */
export const COMPACT_KEY = "wepeop.compact";
/** That like and follower counts are hidden on this device (components/settings/hide-counts.tsx). */
export const HIDE_COUNTS_KEY = "wepeop.hide-counts";
/** Likes, "I saw this too" and follows tapped with no connection, to send (lib/outbox/taps.ts). */
export const TAPS_KEY = "wepeop.taps";
/** Messages written with no connection, to send (lib/messages/pending.ts). */
export const PENDING_MESSAGES_KEY = "wepeop.pending-messages";
/** Where each of the app's tabs was scrolled to, for the one visit (sessionStorage; components/shell/app-shell.tsx). */
export const TAB_PLACES_KEY = "wepeop.tab-places";
/** The size of the words in reading mode on a post (components/posts/reading-mode.tsx). */
export const READING_SIZE_KEY = "wepeop.reading-size";
/** The posts this device watched, and the changes to them it found (components/posts/watched.tsx). */
export const WATCHED_KEYS = ["wepeop.watched", "wepeop.watched.checked", "wepeop.watched.changes", "wepeop.watched.titles"] as const;
/** Using less data on this device (components/feed/low-data.ts), and the day a literacy tip was put away (lib/site/literacy.ts). */
export const LOW_DATA_KEY = "wepeop.low-data";
export const TIP_KEY = "wepeop.tip-away";
/**
 * The app lock, on this device only (components/safety/app-lock.tsx): its passcode's salted hash, and, for this visit
 * (sessionStorage), when the app was last unlocked or left. Away longer than LOCK_AFTER_MS, it locks again.
 */
export const LOCK_KEY = "wepeop.lock";
export const UNLOCKED_KEY = "wepeop.unlocked";
/** Wrong passcodes in a row, and when the next try is allowed: kept, so that opening the page again does not start them over. */
export const LOCK_TRIES_KEY = "wepeop.lock-tries";
export const LOCK_AFTER_MS = 60_000;
/** Whether words on videos (captions and labels) are shown on this device: "off" when not (components/media/captions.ts). */
export const CAPTIONS_KEY = "wepeop.captions";
/** Tips while recording, in the camera (components/camera/capture.tsx): "off" when switched off (Settings, Appearance). */
export const CAMERA_TIPS_KEY = "wepeop.camera-tips";
/** What the panic button does on this phone besides (components/safety/panic-button.tsx): "wipe" clears what it keeps. */
export const PANIC_WIPE_KEY = "wepeop.panic-wipe";
/** Wellbeing on this device (components/safety/wellbeing.tsx): the person's choices, and today's time in the app. */
export const WELLBEING_KEY = "wepeop.wellbeing";
export const WELLBEING_TODAY_KEY = "wepeop.wellbeing.today";
/** The sizes there are, as a share of the usual (everything on the page is measured from it). */
export const TEXT_SIZES = { small: 0.9, usual: 1, large: 1.125, larger: 1.25 } as const;
export type TextSize = keyof typeof TEXT_SIZES;
/** Runs before the page is painted (app/layout.tsx), so a chosen size never flashes the usual one first. */
export const TEXT_BOOT = `(function(){try{var s={small:"90%",large:"112.5%",larger:"125%"}[localStorage.getItem(${JSON.stringify(TEXT_SIZE_KEY)})];if(s)document.documentElement.style.fontSize=s;if(localStorage.getItem(${JSON.stringify(CALM_KEY)})==="on")document.documentElement.dataset.calm="1";if(localStorage.getItem(${JSON.stringify(COMPACT_KEY)})==="on")document.documentElement.dataset.compact="1";if(localStorage.getItem(${JSON.stringify(HIDE_COUNTS_KEY)})==="on")document.documentElement.dataset.hideCounts="1"}catch(e){}})();`;
/**
 * Runs before the page is painted (app/layout.tsx), so a chosen look never flashes the other one first.
 *
 * It lives in this file, which the server can read, on purpose. It used to be exported from the button's own file,
 * which is marked for the browser only; on the server such an export is a placeholder, not the text, so what reached
 * the page was broken code that never ran, and a chosen dark look was forgotten at every page load.
 */
/**
 * Runs before the page is painted (app/layout.tsx): with an app lock set on this phone and the app not unlocked in this
 * visit (or left for longer than LOCK_AFTER_MS), the page is marked locked, so nothing of it shows until it is unlocked.
 */
// (a browser that keeps nothing for the visit: locked all the same, the safer way to be wrong)
export const LOCK_BOOT = `(function(){try{if(!localStorage.getItem(${JSON.stringify(LOCK_KEY)}))return}catch(e){return}var u=0;try{u=Number(sessionStorage.getItem(${JSON.stringify(UNLOCKED_KEY)}))}catch(e){}if(!u||Date.now()-u>${LOCK_AFTER_MS})document.documentElement.dataset.locked="1"})();`;
export const THEME_BOOT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}})();`;

const LONG_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function effectiveDate(): string {
  return LONG_DATE.format(new Date(`${TERMS_VERSION}T00:00:00Z`));
}

export function governingLaw(): string {
  return GOVERNING_STATE ? `the laws of the State of ${GOVERNING_STATE}, ${OPERATOR_COUNTRY}` : `the laws of the ${OPERATOR_COUNTRY}`;
}
