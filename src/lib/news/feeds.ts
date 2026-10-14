// Headlines straight from a fixed set of outlets' own public RSS feeds -- the News page's second source.
//
// GNews's top headlines (gnews.ts) come almost entirely from outlets rated left or lean left, and it cannot be asked
// for particular outlets, so on its own two of the page's three columns would stand nearly empty. These feeds are what
// each outlet publishes for exactly this purpose: a few outlets from each column, each with a feed per topic where it
// has one. Which column an outlet falls in is NOT decided here: it comes from the one table in lean.ts.
//
// Reading a feed needs no key and has no daily allowance, but it is still someone else's server: the service caches
// each feed and asks again at most every half hour. A feed that fails is a failure (FeedError), never empty news.
// NEWS_FEEDS=off turns the feeds off altogether (the page is then GNews alone).
import type { Article } from "@/lib/news/types";

const TIMEOUT_MS = 8_000;
export const MAX_FEED_BYTES = 4_000_000;
const USER_AGENT = "Prosophic/1.0 (+https://prosophic.com)";

const GUARDIAN = "https://www.theguardian.com", NPR = "https://feeds.npr.org", NYT = "https://rss.nytimes.com/services/xml/rss/nyt";
const BBC_SPORT = "https://feeds.bbci.co.uk/sport/rss.xml";
const BBC = "https://feeds.bbci.co.uk/news", HILL = "https://thehill.com", WSJ = "https://feeds.a.dj.com/rss", CNBC = "https://www.cnbc.com/id";
const FOX = "https://moxie.foxnews.com/google-publisher", POST = "https://nypost.com", TIMES = "https://www.washingtontimes.com/rss/headlines/news";

/** The outlet's address (what lean.ts rates it by), its name, and its feed for each topic of the page it covers. */
export const OUTLETS: readonly { domain: string; name: string; feeds: Readonly<Record<string, string>> }[] = [
  { domain: "theguardian.com", name: "The Guardian", feeds: {
    top: `${GUARDIAN}/us/rss`, us: `${GUARDIAN}/us-news/rss`, world: `${GUARDIAN}/world/rss`, business: `${GUARDIAN}/business/rss`,
    technology: `${GUARDIAN}/technology/rss`, science: `${GUARDIAN}/science/rss`, health: `${GUARDIAN}/society/health/rss`,
    sports: `${GUARDIAN}/us/sport/rss`, entertainment: `${GUARDIAN}/us/culture/rss` } },
  { domain: "npr.org", name: "NPR", feeds: {
    top: `${NPR}/1001/rss.xml`, us: `${NPR}/1003/rss.xml`, world: `${NPR}/1004/rss.xml`, business: `${NPR}/1006/rss.xml`,
    technology: `${NPR}/1019/rss.xml`, science: `${NPR}/1007/rss.xml`, health: `${NPR}/1128/rss.xml`,
    sports: `${NPR}/1055/rss.xml`, entertainment: `${NPR}/1008/rss.xml` } },
  { domain: "nytimes.com", name: "The New York Times", feeds: {
    top: `${NYT}/HomePage.xml`, us: `${NYT}/US.xml`, world: `${NYT}/World.xml`, business: `${NYT}/Business.xml`,
    technology: `${NYT}/Technology.xml`, science: `${NYT}/Science.xml`, health: `${NYT}/Health.xml`, entertainment: `${NYT}/Arts.xml` } },
  { domain: "bbc.com", name: "BBC News", feeds: {
    top: `${BBC}/rss.xml`, us: `${BBC}/world/us_and_canada/rss.xml`, world: `${BBC}/world/rss.xml`, business: `${BBC}/business/rss.xml`,
    technology: `${BBC}/technology/rss.xml`, science: `${BBC}/science_and_environment/rss.xml`, health: `${BBC}/health/rss.xml`,
    sports: BBC_SPORT, entertainment: `${BBC}/entertainment_and_arts/rss.xml` } },
  { domain: "thehill.com", name: "The Hill", feeds: {
    top: `${HILL}/feed/`, us: `${HILL}/homenews/feed/`, world: `${HILL}/policy/international/feed/`, business: `${HILL}/business/feed/`,
    technology: `${HILL}/policy/technology/feed/`, health: `${HILL}/policy/healthcare/feed/` } },
  { domain: "wsj.com", name: "The Wall Street Journal", feeds: {
    world: `${WSJ}/RSSWorldNews.xml`, business: `${WSJ}/WSJcomUSBusiness.xml`, technology: `${WSJ}/RSSWSJD.xml` } },
  { domain: "cnbc.com", name: "CNBC", feeds: {
    top: `${CNBC}/100003114/device/rss/rss.html`, business: `${CNBC}/10001147/device/rss/rss.html`,
    technology: `${CNBC}/19854910/device/rss/rss.html`, health: `${CNBC}/10000108/device/rss/rss.html` } },
  { domain: "foxnews.com", name: "Fox News", feeds: {
    top: `${FOX}/latest.xml`, us: `${FOX}/us.xml`, world: `${FOX}/world.xml`, technology: `${FOX}/tech.xml`,
    science: `${FOX}/science.xml`, health: `${FOX}/health.xml`, sports: `${FOX}/sports.xml`, entertainment: `${FOX}/entertainment.xml` } },
  { domain: "foxbusiness.com", name: "Fox Business", feeds: { business: "https://moxie.foxbusiness.com/google-publisher/latest.xml" } },
  { domain: "nypost.com", name: "New York Post", feeds: {
    top: `${POST}/feed/`, us: `${POST}/us-news/feed/`, world: `${POST}/world-news/feed/`, business: `${POST}/business/feed/`,
    technology: `${POST}/tech/feed/`, science: `${POST}/science/feed/`, health: `${POST}/health/feed/`,
    sports: `${POST}/sports/feed/`, entertainment: `${POST}/entertainment/feed/` } },
  { domain: "washingtontimes.com", name: "The Washington Times", feeds: { top: `${TIMES}/`, us: `${TIMES}/national/`, world: `${TIMES}/world/` } },
  { domain: "washingtonexaminer.com", name: "Washington Examiner", feeds: { top: "https://www.washingtonexaminer.com/feed/" } },
];

export class FeedError extends Error {}

export function feedsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !["off", "0", "false", "no"].includes((env.NEWS_FEEDS ?? "").trim().toLowerCase());
}

/** The outlet's address, its name and the feed's address, for each outlet that has a feed on this topic. */
export function feedsFor(topic: string): { domain: string; name: string; address: string }[] {
  return OUTLETS.filter((outlet) => topic in outlet.feeds).map((outlet) => ({ domain: outlet.domain, name: outlet.name, address: outlet.feeds[topic] }));
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

function unescape(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** An element's text as it was written: CDATA opened, entities read once. */
function content(inner: string): string {
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(inner);
  return cdata ? cdata[1] : unescape(inner);
}

/** A feed's text as plain words: its markup dropped, its entities read, its spacing collapsed. */
function plain(text: string | undefined): string {
  return unescape((text ?? "").replace(/<[^>]*>/g, " ")).split(/\s+/).filter(Boolean).join(" ");
}

/** A feed's date (RSS's "Wed, 01 Apr 2026 10:00:00 GMT" or Atom's ISO form) as "2026-04-01T10:00:00Z"; "" if unreadable. */
function when(text: string | undefined): string {
  const moment = new Date((text ?? "").trim());
  return (text ?? "").trim() && !Number.isNaN(moment.getTime()) ? moment.toISOString().replace(/\.\d{3}Z$/, "Z") : "";
}

const local = (tag: string) => tag.split(":").pop()!.toLowerCase();

/** A picture this wide is enough for the page (the copy shown is 640 pixels wide). */
const WIDE_ENOUGH = 600;
const attribute = (tag: string, name: string) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1] ?? "";
const webPicture = (address: string) => {
  const cleaned = unescape(address).trim();
  return /^https?:\/\//i.test(cleaned) ? cleaned : "";
};

/**
 * The picture a feed gives with an item, if it gives one: a media element marked as (or looking like) an image, a
 * thumbnail, an image enclosure, or failing those the first picture in the item's own text.
 */
function pictureOf(item: string, description: string): string {
  // Of several sizes, the smallest that is still wide enough for the page; failing that, the largest given.
  const offered = (item.match(/<media:content\b[^>]*>/gi) ?? [])
    .map((tag) => ({ url: webPicture(attribute(tag, "url")), kind: `${attribute(tag, "medium")} ${attribute(tag, "type")}`.toLowerCase(), width: Number(attribute(tag, "width")) || 0 }))
    .filter(({ url, kind }) => url && (kind.includes("image") || (!kind.trim() && /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(url))));
  if (offered.length) {
    const wideEnough = offered.filter((picture) => picture.width >= WIDE_ENOUGH).sort((a, b) => a.width - b.width);
    return (wideEnough[0] ?? [...offered].sort((a, b) => b.width - a.width)[0]).url;
  }
  for (const tag of item.match(/<media:thumbnail\b[^>]*>/gi) ?? []) {
    if (webPicture(attribute(tag, "url"))) return webPicture(attribute(tag, "url"));
  }
  for (const tag of item.match(/<enclosure\b[^>]*>/gi) ?? []) {
    if (/image\//i.test(attribute(tag, "type")) && webPicture(attribute(tag, "url"))) return webPicture(attribute(tag, "url"));
  }
  const inText = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(description);
  return inText ? webPicture(inText[1]) : "";
}

/**
 * The items of an RSS or Atom document, as title, description, url and publishedAt. Throws FeedError for anything that
 * is not a feed. (No entity of the document's own is ever expanded: a feed has no use for one, and a document that
 * declares any is refused.)
 */
export function parseFeed(raw: string): Article[] {
  if (raw.includes("<!ENTITY")) throw new FeedError("the feed declares entities");
  const root = /<(?!\?|!)([A-Za-z_][\w:.-]*)[\s>]/.exec(raw)?.[1];
  if (!root) throw new FeedError("the feed is not readable XML");
  const found: Article[] = [];
  for (const item of raw.matchAll(/<((?:[\w.-]+:)?(?:item|entry))\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)) {
    const fields = new Map<string, string>();
    let link = "";
    // (the item's own children: each element, with its attributes and what is inside it)
    for (const child of item[2].matchAll(/<([A-Za-z_][\w:.-]*)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1\s*>)/g)) {
      const name = local(child[1]);
      const inner = child[3] ?? "";
      if (name === "link") {
        const rel = /\brel\s*=\s*["']([^"']*)["']/i.exec(child[2])?.[1] ?? "alternate";
        const href = /\bhref\s*=\s*["']([^"']*)["']/i.exec(child[2])?.[1] ?? "";
        link = link || content(inner).trim() || (rel === "alternate" ? unescape(href) : "");
      } else if (!fields.has(name)) {
        fields.set(name, content(inner));
      }
    }
    const title = plain(fields.get("title"));
    if (!title || !/^https?:\/\//i.test(link)) continue;   // nothing a reader could open
    const image = pictureOf(item[2], `${fields.get("description") ?? ""} ${fields.get("encoded") ?? ""}`);
    found.push({
      title,
      description: plain(fields.get("description") ?? fields.get("summary")),
      url: link,
      publishedAt: when(fields.get("pubdate") ?? fields.get("published") ?? fields.get("updated") ?? fields.get("date")),
      ...(image ? { image } : {}),
    });
  }
  if (found.length === 0 && !["rss", "feed", "rdf"].includes(local(root))) throw new FeedError("the document is not a feed");
  return found;
}

export async function fetchFeed(url: string): Promise<Article[]> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "follow",
    });
  } catch {
    throw new FeedError("could not be reached");
  }
  if (!response.ok) throw new FeedError(`HTTP ${response.status}`);
  const raw = Buffer.from(await response.arrayBuffer());
  if (raw.length > MAX_FEED_BYTES) throw new FeedError("the feed is too large");
  return parseFeed(raw.toString("utf8"));
}
