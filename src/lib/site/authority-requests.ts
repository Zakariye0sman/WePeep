// Requests from authorities (the owner's spec, 29 October 2026: a transparency report that counts them): each is written
// down in the admin portal, as what it was and how it ended, and counted. The record has nowhere to put who or what it
// concerned, on purpose: it only ever needs to be a number, and a list of those people must not exist here.
//
// The counts stay private until PUBLISH_AUTHORITY_REQUESTS="yes". Saying them in public is for a lawyer to clear first,
// the owner decided with the spec: some orders limit what may be said of them, and even a plain "0" is a statement that
// has to stay true, and that cannot quietly stop being made (docs/features/integrity.md).
import { db } from "@/lib/db";

export const REQUEST_SOURCES = ["LAW_ENFORCEMENT", "COURT", "OTHER_GOVERNMENT"] as const;
export const REQUEST_KINDS = ["DATA", "REMOVAL"] as const;
export const REQUEST_OUTCOMES = ["OPEN", "COMPLIED", "PARTLY", "REFUSED"] as const;

export type RequestSource = (typeof REQUEST_SOURCES)[number];
export type RequestKind = (typeof REQUEST_KINDS)[number];
export type RequestOutcome = (typeof REQUEST_OUTCOMES)[number];

export const SOURCE_WORDS: Record<RequestSource, string> = { LAW_ENFORCEMENT: "Police and law enforcement", COURT: "Courts", OTHER_GOVERNMENT: "Other government bodies" };
export const KIND_WORDS: Record<RequestKind, string> = { DATA: "For information about someone", REMOVAL: "To take something down" };
export const OUTCOME_WORDS: Record<RequestOutcome, string> = { OPEN: "Not decided yet", COMPLIED: "Complied with", PARTLY: "Partly complied with", REFUSED: "Refused" };

/** A sentence the person can act on. */
export class AuthorityRequestError extends Error {}

const one = <T extends string>(value: string | null | undefined, allowed: readonly T[], words: string): T => {
  if (!allowed.includes(value as T)) throw new AuthorityRequestError(`Choose ${words}.`);
  return value as T;
};

export async function recordRequest(asked: { receivedOn: string | null | undefined; source: string | null | undefined; kind: string | null | undefined }, now = new Date()): Promise<void> {
  const source = one(asked.source, REQUEST_SOURCES, "who sent it");
  const kind = one(asked.kind, REQUEST_KINDS, "what it asked for");
  const receivedAt = new Date(`${asked.receivedOn ?? ""}T12:00:00Z`);
  if (Number.isNaN(receivedAt.getTime()) || receivedAt > now) throw new AuthorityRequestError("Give the day it arrived.");
  await db.authorityRequest.create({ data: { receivedAt, source, kind } });
}

export async function decideRequest(id: string, outcome: string | null | undefined): Promise<void> {
  const done = await db.authorityRequest.updateMany({ where: { id }, data: { outcome: one(outcome, REQUEST_OUTCOMES, "how it ended") } });
  if (!done.count) throw new AuthorityRequestError("That request is no longer there.");
}

/** A count for each who, what and how it ended, that happened since then. */
export async function requestCounts(since: Date | null) {
  const rows = await db.authorityRequest.groupBy({ by: ["source", "kind", "outcome"], where: since ? { receivedAt: { gte: since } } : {}, _count: { _all: true } });
  const total = (match: (row: (typeof rows)[number]) => boolean) => rows.filter(match).reduce((sum, row) => sum + row._count._all, 0);
  return {
    all: total(() => true),
    sources: REQUEST_SOURCES.map((source) => ({ source, count: total((row) => row.source === source) })),
    kinds: REQUEST_KINDS.map((kind) => ({ kind, count: total((row) => row.kind === kind) })),
    outcomes: REQUEST_OUTCOMES.map((outcome) => ({ outcome, count: total((row) => row.outcome === outcome) })),
  };
}

/** Whether the counts are said in public yet. */
export const requestsPublished = () => process.env.PUBLISH_AUTHORITY_REQUESTS === "yes";
