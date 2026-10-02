// Where the News page keeps what it has fetched and what the AI has scored: three small tables (NewsSource, NewsScore,
// NewsState). A version mark changes whenever the headlines or the scores do, so that a second process (a separate
// worker) notices and reads them again.
import { randomUUID } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Article } from "@/lib/news/types";

export type SourceEntry = { fetchedAt: string; articles: Article[] };
export type Score = { score: number; reasons: string[]; basis: string; scoredAt: string };
export type Requests = { day: string; count: number };

export type Held = {
  version: string;
  /** "gnews:<category>" or a feed's address -> what it last gave. */
  sources: Record<string, SourceEntry>;
  /** Article id -> what the AI gave it. */
  scores: Record<string, Score>;
  /** The GNews requests made on one UTC day. */
  requests: Requests;
  /** Topic id -> when it was last asked for. */
  asked: Record<string, string>;
};

export interface NewsStore {
  version(): Promise<string>;
  load(): Promise<Held>;
  /** Each save of headlines or scores gives back the new version mark. */
  saveSource(key: string, entry: SourceEntry): Promise<string>;
  saveScores(scored: Record<string, Score>, expired: readonly string[]): Promise<string>;
  saveRequests(requests: Requests): Promise<void>;
  saveAsked(asked: Record<string, string>): Promise<void>;
}

const isArticle = (value: unknown): value is Article =>
  typeof value === "object" && value !== null && typeof (value as Article).title === "string" && typeof (value as Article).url === "string";

async function setState(key: string, value: Prisma.InputJsonValue): Promise<void> {
  await db.newsState.upsert({ where: { key }, update: { value }, create: { key, value } });
}

async function mark(): Promise<string> {
  const version = randomUUID();
  await setState("version", { version });
  return version;
}

export const databaseNewsStore: NewsStore = {
  async version() {
    const row = await db.newsState.findUnique({ where: { key: "version" }, select: { value: true } });
    return String((row?.value as { version?: unknown } | null)?.version ?? "");
  },

  async load() {
    const [sources, scores, states] = await Promise.all([db.newsSource.findMany(), db.newsScore.findMany(), db.newsState.findMany()]);
    const state = new Map(states.map((row) => [row.key, row.value as Record<string, unknown> | null]));
    const requests = state.get("gnews-requests");
    const asked = state.get("asked");
    return {
      version: String(state.get("version")?.version ?? ""),
      // (rows that are not what was saved -- a damaged value -- are left out, never guessed at)
      sources: Object.fromEntries(
        sources
          .filter((row) => Array.isArray(row.articles))
          .map((row) => [row.key, { fetchedAt: row.fetchedAt.toISOString(), articles: (row.articles as unknown[]).filter(isArticle).map((article) => ({ ...article, description: article.description ?? "", publishedAt: article.publishedAt ?? "" })) }]),
      ),
      scores: Object.fromEntries(
        scores
          .filter((row) => Array.isArray(row.reasons))
          .map((row) => [row.articleId, { score: row.score, reasons: (row.reasons as unknown[]).filter((reason): reason is string => typeof reason === "string"), basis: row.basis, scoredAt: row.scoredAt.toISOString() }]),
      ),
      requests: typeof requests?.day === "string" && typeof requests?.count === "number" ? { day: requests.day, count: requests.count } : { day: "", count: 0 },
      asked: Object.fromEntries(Object.entries(asked ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === "string")),
    };
  },

  async saveSource(key, entry) {
    const data = { fetchedAt: new Date(entry.fetchedAt), articles: entry.articles as unknown as Prisma.InputJsonValue };
    await db.newsSource.upsert({ where: { key }, update: data, create: { key, ...data } });
    return mark();
  },

  async saveScores(scored, expired) {
    await db.$transaction([
      ...Object.entries(scored).map(([articleId, score]) => {
        const data = { score: score.score, reasons: score.reasons, basis: score.basis, scoredAt: new Date(score.scoredAt) };
        return db.newsScore.upsert({ where: { articleId }, update: data, create: { articleId, ...data } });
      }),
      ...(expired.length ? [db.newsScore.deleteMany({ where: { articleId: { in: [...expired] } } })] : []),
    ]);
    return mark();
  },

  async saveRequests(requests) {
    await setState("gnews-requests", requests);
  },

  async saveAsked(asked) {
    await setState("asked", asked);
  },
};
