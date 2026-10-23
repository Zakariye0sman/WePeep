// A link in a post, shown as a card: the page's own title, a line about it, its site and its picture, as the page says
// them (its Open Graph tags, else its title and description). This server reads the page when the card is first shown,
// the careful way (lib/factcheck/retrieve.ts: public addresses only, checked again after every redirect, a size limit),
// and keeps what it says for a week; its picture is fetched and made small here too (lib/news/images.ts). So a reader's
// browser is never sent to the linked site until they choose to go, and the site sees this server, not them. Only a
// link in a post is read this way: this is not a way to fetch any address someone likes.
import type { LinkPreview } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { fetchPublicFile, NotFetchable, type FetchPolicy } from "@/lib/factcheck/retrieve";
import { take } from "@/lib/moderation/limits";

const PAGE_BYTES = 400_000;
const DAY = 86_400_000;
/** What a page said is kept this long, then read again when next shown. */
const KEPT_DAYS = 7;
/** A page that could not be read is not asked for again for this long. */
const FAILED_HOURS = 24;

/** A card as the site sends it to a page. */
export type LinkCard = { url: string; host: string; title: string; description: string | null; siteName: string | null; picture: string | null };

function decode(text: string): string {
  return text
    .replace(/&#(\d+);/g, (whole, code: string) => (Number(code) > 0 && Number(code) < 0x110000 ? String.fromCodePoint(Number(code)) : whole))
    .replace(/&#x([0-9a-f]+);/gi, (whole, code: string) => (parseInt(code, 16) > 0 && parseInt(code, 16) < 0x110000 ? String.fromCodePoint(parseInt(code, 16)) : whole))
    .replace(/&nbsp;/gi, " ").replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const cut = (text: string | null, most: number) => (text ? (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text) : null);

/** What a page says of itself: its Open Graph tags (or Twitter's), else its title and description. */
export function cardOf(html: string, url: string): { title: string | null; description: string | null; siteName: string | null; image: string | null } {
  const head = html.slice(0, 200_000);
  const tags = head.match(/<meta\b[^>]*>/gi) ?? [];
  const attribute = (tag: string, name: string) => {
    const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
    return found ? (found[1] ?? found[2] ?? found[3] ?? "") : null;
  };
  const meta = (...keys: string[]) => {
    for (const key of keys) {
      for (const tag of tags) {
        if ((attribute(tag, "property") ?? attribute(tag, "name") ?? "").toLowerCase() !== key) continue;
        const content = decode(attribute(tag, "content") ?? "");
        if (content) return content;
      }
    }
    return null;
  };
  const title = meta("og:title", "twitter:title") ?? (decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? "") || null);
  const picture = meta("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src");
  let image: string | null = null;
  if (picture) {
    try {
      const address = new URL(picture, url);
      if ((address.protocol === "https:" || address.protocol === "http:") && address.toString().length <= 2000) image = address.toString();
    } catch {
      /* not an address */
    }
  }
  return { title: cut(title, 200), description: cut(meta("og:description", "twitter:description", "description"), 300), siteName: cut(meta("og:site_name"), 80), image };
}

/** A page's words as text, in the character set it says it is in (UTF-8 when it does not say, or says one unknown). */
function textOfPage(body: Buffer, contentType: string): string {
  const said = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(body.subarray(0, 4096).toString("latin1"))?.[1] ?? "utf-8";
  try {
    return new TextDecoder(said.toLowerCase()).decode(body);
  } catch {
    return body.toString("utf8");
  }
}

export function cardFrom(row: Pick<LinkPreview, "id" | "url" | "title" | "description" | "siteName" | "imageUrl">): LinkCard {
  return { url: row.url, host: new URL(row.url).host.replace(/^www\./, ""), title: row.title ?? "", description: row.description, siteName: row.siteName, picture: row.imageUrl ? `/api/links/${row.id}/picture` : null };
}

/** (one reading of a page at a time, however many people look at once) */
const reading = new Map<string, Promise<LinkPreview | null>>();

/**
 * What the page at this address says of itself: kept from before, or read now (counted against `who`, the person or
 * connection looking, when it is read). Null when it says nothing usable, or could not be read.
 */
export async function previewOf(url: string, options: { who?: string; policy?: FetchPolicy; now?: Date } = {}): Promise<LinkPreview | null> {
  const now = options.now ?? new Date();
  const kept = await db.linkPreview.findUnique({ where: { url } });
  if (kept) {
    const age = now.getTime() - kept.fetchedAt.getTime();
    if (kept.ok ? age < KEPT_DAYS * DAY : age < FAILED_HOURS * 3_600_000) return kept.ok ? kept : null;
  }
  const running = reading.get(url);
  if (running) return running;
  if (options.who) take("preview", options.who);
  const work = (async () => {
    let card: ReturnType<typeof cardOf> | null = null;
    try {
      const page = await fetchPublicFile(url, { maxBytes: PAGE_BYTES, accept: "text/html,application/xhtml+xml;q=0.9", policy: options.policy });
      if (/^(text\/html|application\/xhtml\+xml)\b/i.test(page.contentType)) card = cardOf(textOfPage(page.body, page.contentType), url);
    } catch (error) {
      if (!(error instanceof NotFetchable)) console.error("[links] a page could not be read", error instanceof Error ? error.message : error);
    }
    const ok = Boolean(card?.title);
    const data = { title: card?.title ?? null, description: card?.description ?? null, siteName: card?.siteName ?? null, imageUrl: card?.image ?? null, ok, fetchedAt: now };
    const row = await db.linkPreview.upsert({ where: { url }, create: { url, ...data }, update: data });
    return ok ? row : null;
  })().finally(() => reading.delete(url));
  reading.set(url, work);
  return work;
}
