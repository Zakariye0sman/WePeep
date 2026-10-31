// Coordinated campaigns (the owner's spec, 29 October 2026: "Coordinated campaign detection for groups pushing false
// stories"). The same words, or a link to the same page, from CAMPAIGN_PEOPLE or more different accounts within
// CAMPAIGN_HOURS. This only shows moderators what to look at, on /moderation, with how many of the accounts are new:
// people often do share the same news, so nothing happens to any post or account by itself, and nothing here touches
// a feed or a label. Moderators cannot see an anonymous post's author here more than they already can.
import { db } from "@/lib/db";

export const CAMPAIGN_PEOPLE = 3;
export const CAMPAIGN_HOURS = 48;
/** Shorter than this, the same words mean nothing ("Thanks", "So sad"). */
const WORDS_FROM = 40;
const NEW_ACCOUNT_DAYS = 7;
const LOOKED_AT = 3000;

export type CampaignRow = { id: string; authorId: string; username: string | null; accountAt: Date; text: string; links: string[] };
export type Campaign = { key: string; kind: "words" | "link"; sample: string; people: number; newAccounts: number; posts: { id: string; username: string | null }[] };

/** Words as they are compared: small letters, no punctuation or web addresses, single spaces. */
export function sameWords(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A link as it is compared: its host and path, without what follows them. */
export function sameLink(url: string): string | null {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.replace(/^www\./, "")}${parsed.pathname.replace(/\/+$/, "")}`.toLowerCase();
  } catch {
    return null;
  }
}

/** The groups among these posts, those with the most people first. Pure, for the tests. */
export function groupCoordinated(rows: readonly CampaignRow[], now = new Date()): Campaign[] {
  const groups = new Map<string, { kind: Campaign["kind"]; sample: string; rows: CampaignRow[] }>();
  const add = (key: string, kind: Campaign["kind"], sample: string, row: CampaignRow) => {
    const group = groups.get(key) ?? { kind, sample, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  };
  for (const row of rows) {
    const words = sameWords(row.text);
    if (words.length >= WORDS_FROM) add(`words:${words}`, "words", row.text, row);
    for (const link of new Set(row.links.flatMap((url) => sameLink(url) ?? []))) add(`link:${link}`, "link", link, row);
  }
  const fresh = now.getTime() - NEW_ACCOUNT_DAYS * 86_400_000;
  const found: Campaign[] = [];
  for (const [key, group] of groups) {
    const people = new Map(group.rows.map((row) => [row.authorId, row]));
    if (people.size < CAMPAIGN_PEOPLE) continue;
    found.push({
      key,
      kind: group.kind,
      sample: group.sample.slice(0, 200),
      people: people.size,
      newAccounts: [...people.values()].filter((row) => row.accountAt.getTime() > fresh).length,
      posts: group.rows.slice(0, 10).map((row) => ({ id: row.id, username: row.username })),
    });
  }
  return found.sort((a, b) => b.people - a.people || b.newAccounts - a.newAccounts);
}

/** What moderators are shown: the groups in the last CAMPAIGN_HOURS. */
export async function coordinatedGroups(now = new Date()): Promise<Campaign[]> {
  const posts = await db.post.findMany({
    where: { removedAt: null, createdAt: { gt: new Date(now.getTime() - CAMPAIGN_HOURS * 3_600_000) } },
    orderBy: { createdAt: "desc" },
    take: LOOKED_AT,
    select: { id: true, authorId: true, headline: true, body: true, links: { select: { url: true } }, author: { select: { username: true, createdAt: true } } },
  });
  return groupCoordinated(posts.map((post) => ({ id: post.id, authorId: post.authorId, username: post.author.username, accountAt: post.author.createdAt, text: [post.headline ?? "", post.body].join(" ").trim(), links: post.links.map((link) => link.url) })), now).slice(0, 20);
}
