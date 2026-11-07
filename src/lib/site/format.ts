// How things are worded on the page: times, excerpts, counts. Times and dates are said in the page's language where one
// is given (lib/site/i18n.ts), and in English otherwise.
import type { Lang } from "@/lib/site/i18n";

const UNITS: [number, string][] = [
  [60, "second"],
  [60, "minute"],
  [24, "hour"],
  [7, "day"],
  [4.345, "week"],
  [12, "month"],
  [Number.POSITIVE_INFINITY, "year"],
];

/** "3 hours ago", "just now", "2 weeks ago" (in Spanish "hace 3 horas", "justo ahora"). */
export function timeAgo(date: Date, now = new Date(), lang: Lang = "en"): string {
  let value = Math.max(0, (now.getTime() - date.getTime()) / 1000);
  if (value < 45) return lang === "es" ? "justo ahora" : "just now";
  for (const [size, name] of UNITS) {
    if (value < size) {
      const whole = Math.max(1, Math.round(value));
      if (lang !== "en") return new Intl.RelativeTimeFormat(lang, { numeric: "always" }).format(-whole, name as Intl.RelativeTimeFormatUnit);
      return `${whole} ${name}${whole === 1 ? "" : "s"} ago`;
    }
    value /= size;
  }
  return lang === "es" ? "hace mucho" : "long ago";
}

/** The same as the feeds people know say it: "now", "5m", "2h", "3d", and after a week the date. */
export function shortAgo(date: Date, now = new Date(), lang: Lang = "en"): string {
  const seconds = Math.max(0, (now.getTime() - date.getTime()) / 1000);
  const es = lang === "es";
  if (seconds < 45) return es ? "ahora" : "now";
  if (seconds < 3_600) return `${Math.max(1, Math.round(seconds / 60))}${es ? " min" : "m"}`;
  if (seconds < 86_400) return `${Math.round(seconds / 3_600)}${es ? " h" : "h"}`;
  if (seconds < 7 * 86_400) return `${Math.round(seconds / 86_400)}${es ? " d" : "d"}`;
  return dayOnly(date, lang);
}

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "2 Oct 2026, 14:05 UTC": one clock for everyone, stated. */
export const fullDate = (date: Date) => DATE.format(date);
const DAY_ES = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const dayOnly = (date: Date, lang: Lang = "en") => (lang === "es" ? DAY_ES : DAY).format(date);

/** The start of a text, cut at a word, for a card. */
export function excerpt(text: string, max = 240): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 40)).replace(/[\s,;:.]+$/, "")}…`;
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** A post this long (in characters) is long-form: an article on its author's profile, with reading mode on its page. */
export const LONG_READ_FROM = 600;
/** How long a long post takes to read ("4 min read", as Medium and Substack say it), at 220 words a minute; null for a short one. */
export function readingTime(text: string, lang: Lang = "en"): string | null {
  if (text.length < LONG_READ_FROM) return null;
  const words = text.trim().split(/\s+/).length;
  const minutes = Math.max(1, Math.round(words / 220));
  return lang === "es" ? `${minutes} min de lectura` : `${minutes} min read`;
}

/** (DEBATE: the few posts made in the Debate section before it was closed. A reply is kept under the same name.) */
export const POST_TYPE_LABEL: Record<string, string> = { REPORT: "Report", FOOTAGE: "Footage", LOCAL_ISSUE: "Local issue", DEBATE: "Discussion" };

/**
 * What a post is, in a word, from what it holds and not only from the kind it was filed under: a clip, a picture,
 * footage, a document; a reply; otherwise its kind. (Every post made of a file used to be called "Footage", whatever
 * the file was.) Told by the first file, which is the one a card shows.
 */
export function postKind(post: { type: string; clip?: boolean; parentId?: string | null; media: readonly { kind: string }[] }): string {
  if (post.parentId) return "Reply";
  if (post.clip) return "Clip";
  const first = post.type === "FOOTAGE" ? post.media[0]?.kind : undefined;
  if (first === "IMAGE") return "Picture";
  if (first === "DOCUMENT") return "Document";
  return POST_TYPE_LABEL[post.type] ?? "Post";
}

/**
 * What a post is, said once on it (the owner, 7 November 2026: a card said it twice, "Report" on one line and
 * "Analysis" on another, or "Local issue" beside "Lost pet"): an appeal says it in its own mark, and an opinion in its
 * label, so there it is not said again (null); an analysis is "Analysis"; otherwise what it holds, or its kind (postKind).
 */
export function kindWord(post: { type: string; clip?: boolean; parentId?: string | null; media: readonly { kind: string }[]; stance?: string | null; status?: string; appeal?: string | null }): string | null {
  if (post.parentId) return "Reply";
  if (post.appeal) return null;
  if (post.stance === "ANALYSIS") return "Analysis";
  if (post.stance === "OPINION") return post.status === "UNVERIFIED" || post.status === "VERIFIED" ? null : "Opinion";
  return postKind(post);
}

/** How many times a clip was watched, as the apps people know say it: "1 view", "940 views", "12K views". */
export function viewsWord(views: number): string {
  if (views === 1) return "1 view";
  const said = views < 10_000 ? views.toLocaleString("en") : new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(views);
  return `${said} views`;
}

/** The word between what a post is and its place: "Footage from Mill Street", "Local issue in Mill Street". */
export const placeWord = (type: string): string => (type === "LOCAL_ISSUE" ? "in" : "from");

export const EVIDENCE_TYPE_LABEL: Record<string, string> = {
  PRIMARY_DOCUMENT: "Primary document",
  FOOTAGE: "Footage",
  OFFICIAL_RECORD: "Official record",
  NEWS_ARTICLE: "News article",
  DATA: "Data",
  OPINION: "Opinion",
};
