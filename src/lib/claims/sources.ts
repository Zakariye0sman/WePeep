// Where a piece of evidence comes from. A link's source is the site it is on; a file someone uploaded, or a post here
// that is cited, has its author as its source. Sources are what independence is counted over (lib/claims/independence.ts),
// and SourceGroup rows say which of them share an owner or an origin.
import type { Prisma } from "@/generated/prisma/client";
import type { EvidenceType } from "@/lib/claims/status";
import { hostOf } from "@/lib/site/text";

type Tx = Prisma.TransactionClient;

const KIND_FOR: Record<EvidenceType, "NEWS_OUTLET" | "OFFICIAL_BODY" | "PRIMARY_DOCUMENT" | "OTHER"> = {
  NEWS_ARTICLE: "NEWS_OUTLET",
  OPINION: "NEWS_OUTLET",
  OFFICIAL_RECORD: "OFFICIAL_BODY",
  PRIMARY_DOCUMENT: "PRIMARY_DOCUMENT",
  DATA: "OTHER",
  FOOTAGE: "OTHER",
};

/** The source a link belongs to: the site it is on. Made the first time that site is cited. */
export async function sourceForUrl(tx: Tx, url: string, type: EvidenceType): Promise<string | null> {
  const domain = hostOf(url);
  if (!domain) return null;
  const source = await tx.source.upsert({ where: { domain }, update: {}, create: { domain, name: domain, kind: KIND_FOR[type] }, select: { id: true } });
  return source.id;
}

/** A person here as a source: everything they upload, and every post of theirs that is cited, counts as one source. */
export async function sourceForReporter(tx: Tx, userId: string): Promise<string> {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true } });
  const source = await tx.source.upsert({
    where: { userId },
    update: {},
    create: { userId, name: user.username ? `@${user.username}` : "A reporter on Prosophic", kind: "PROSOPHIC_REPORTER" },
    select: { id: true },
  });
  return source.id;
}
