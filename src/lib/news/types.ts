// The shapes the News page is made of.
import type { Column, Lean } from "@/lib/news/lean";

/** A headline as it was fetched. `publishedAt` is "2026-04-01T10:00:00Z", or "" when the source gave no readable time. */
export type Article = {
  title: string;
  description: string;
  url: string;
  publishedAt: string;
  sourceName?: string;
  sourceUrl?: string;
  /** The address of the picture the publisher gave with the story, if it gave one. */
  image?: string;
};

export type Band = "strong" | "plain" | "weak" | "none";

export type AlsoReported = { source: string; leanLabel: string | null; title: string; url: string; publishedAt: string };

/** A report's Reliability as a reader is shown it. */
export type Reliability = {
  /** 0 to 100, decided by the AI; null for an opinion piece or a report not scored yet. */
  score: number | null;
  /** What the score rests on: "Single report", "Corroborated", "Widely corroborated", or "Opinion". */
  label: string;
  band: Band;
  /** A score is still to come. */
  pending: boolean;
  reasons: string[];
  alsoReported: AlsoReported[];
  alsoCount: number;
  note: string;
  how: string | null;
  /** The side reporting it when the other is not (lib/news/reliability.ts, blindspotOf), or null. */
  blindspot: "left" | "right" | null;
};

export type ShownArticle = {
  id: string;
  title: string;
  url: string;
  publishedAt: string;
  /** Cut short, for a card. */
  description: string;
  /** The publisher's own summary, for the reader. Never their article. */
  summary: string;
  source: string;
  domain: string;
  lean: Lean | null;
  leanLabel: string | null;
  /** The publisher gave a picture with the story: this site serves a small copy of it at /news/image/<id>. */
  picture: boolean;
  reliability: Reliability;
};

export type NewsPage = {
  topic: string;
  topics: { id: string; label: string; emoji: string }[];
  query: string;
  columns: Record<Column, ShownArticle[]>;
  unrated: ShownArticle[];
  /** Older headlines are held than the page shows: the reader can ask for them. */
  older: boolean;
  updatedAt: string | null;
  notice: string | null;
  /** Reports on the page are still waiting for their score and the AI is answering: worth asking again shortly. */
  scoring: boolean;
};

export type Headline = Pick<ShownArticle, "id" | "title" | "source" | "leanLabel" | "picture" | "description" | "publishedAt"> & { reliability: Pick<Reliability, "score" | "label" | "band" | "pending" | "blindspot"> };
