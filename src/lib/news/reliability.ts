// A news article's Reliability, as a reader is shown it: the percentage the AI gave the report (scoring.ts), the AI's
// reasons, and the other newsrooms' reports of the same story that it had to go on (corroboration.ts).
//
// A claim in a post is checked against the evidence attached to it. A news report from the last few hours has none
// attached: what exists on the day is the report itself and whether other newsrooms are independently reporting the
// same thing. That is what the AI is given, and it is all it is given -- it cannot look anything up -- so the score is
// its judgement of how much stands behind the report, never a finding that a statement in it is true or false. The
// words beside the number say what the score rests on ("Single report", "Corroborated", "Widely corroborated"), and
// those come from the matching reports themselves, not from the AI.
//
// Until the AI has scored a report there is no number, and the page says so; no stand-in is made up.
//
// Opinion, commentary and editorials are never scored: an opinion is not a factual report, and they are not sent to
// the AI at all.
import { COLUMN_OF, LEAN_LABELS, domainOf, leanOf, type Column } from "@/lib/news/lean";
import type { Article, Reliability } from "@/lib/news/types";

export const STRONG_FROM = 70;
export const WEAK_BELOW = 30;
/** This many other newsrooms (or every side) is "widely corroborated". */
const WIDELY = 3;
const MAX_LISTED = 6;

const OPINION_ADDRESS = /\/(opinions?|commentisfree|commentary|editorials?|columnists?|columns?|op-?eds?|ideas|voices|letters)(\/|$)/i;
const OPINION_TITLE = /^\s*(opinion|editorial|commentary|op-?ed|letters?( to the editor)?|column|analysis)\s*[:|]/i;
// "JANE DOE: Now is the time..." -- a commentator's name in capitals before a colon is how several outlets head a column.
const BYLINE_TITLE = /^\s*(?:[A-Z][A-Z.'’-]+\s+){1,3}[A-Z][A-Z.'’-]+:\s/;
const NOT_A_NAME = new Set("BREAKING NEWS WATCH LIVE UPDATE UPDATES EXCLUSIVE VIDEO PHOTOS ALERT REPORT".split(" "));

export const SIDE_WORDS: Record<Column, string> = { left: "left", center: "unbiased", right: "right" };
export const HOW =
  "Scored by WePeep's AI from the headline, the publisher's summary and the other newsrooms reporting the same story. It cannot look anything up, so this is its judgement of how much stands behind the report.";
export const NOT_A_VERDICT =
  "A low number means little stands behind the report yet, which is normal for a new, local or exclusive story. It is not a finding that the report is wrong, and it has nothing to do with the outlet's side.";
export const NOT_SCORED_YET = "Scores usually appear within a minute or two of a headline arriving.";
export const OPINION = "An opinion is not a factual report.";

/**
 * A blindspot (the owner, 5 November 2026: "Blindspot on News"): a story that rated outlets on one side are reporting
 * and none on the other is, so that someone who reads only the other side may never see it. It takes this many rated
 * reports (the story's own among them; one per newsroom, as everywhere), at least four in five from that side.
 */
export const BLINDSPOT_FROM = 3;
type Side = Exclude<Column, "center">;
/** What a blindspot says, by the side that IS reporting it. (Among the outlets this site reads: never all there are.) */
export const BLINDSPOT_WORDS: Record<Side, string> = {
  left: "A blindspot: among the outlets WePeep reads, only ones that lean left have reported this so far, and none on the right. Someone who reads only the right may not have seen it.",
  right: "A blindspot: among the outlets WePeep reads, only ones that lean right have reported this so far, and none on the left. Someone who reads only the left may not have seen it.",
};

/** The side reporting a story the other is not (BLINDSPOT_FROM), or null. Opinion pieces are not counted as either. */
export function blindspotOf(article: Article, alsoReported: readonly Article[]): Side | null {
  const sides = [article, ...alsoReported].filter((report) => !isOpinion(report)).map(sideOf).filter((side): side is Column => side !== null);
  if (sides.length < BLINDSPOT_FROM) return null;
  for (const [side, other] of [["left", "right"], ["right", "left"]] as const) {
    if (!sides.includes(other) && sides.filter((one) => one === side).length * 5 >= sides.length * 4) return side;
  }
  return null;
}

export function isOpinion(article: Pick<Article, "title" | "url">): boolean {
  const title = article.title || "";
  if (OPINION_ADDRESS.test(article.url || "") || OPINION_TITLE.test(title)) return true;
  const byline = BYLINE_TITLE.exec(title);
  return Boolean(byline) && !(byline![0].match(/[A-Z]+/g) ?? []).some((word) => NOT_A_NAME.has(word));
}

/** The column an article's outlet falls in ("left", "center" or "right"), or null if the outlet is not rated. */
export function sideOf(article: Pick<Article, "url" | "sourceUrl">): Column | null {
  const lean = leanOf(article.sourceUrl || "", article.url || "");
  return lean ? COLUMN_OF[lean] : null;
}

export function outletOf(article: Pick<Article, "url" | "sourceUrl" | "sourceName">): string {
  return article.sourceName || domainOf(article.sourceUrl || "") || domainOf(article.url || "");
}

/**
 * What a score was worked out from, coarsely: how many other newsrooms (up to five) and how many sides. When this
 * changes -- another newsroom picks the story up -- the report is worth scoring again.
 */
export function basis(alsoReported: readonly Article[]): string {
  const sides = new Set(alsoReported.map(sideOf).filter(Boolean));
  return `${Math.min(alsoReported.length, 5)}:${sides.size}`;
}

export type ReportForTheAi = { id: string; outlet: string; headline: string; summary: string; alsoReportedBy: { outlet: string; side: string; headline: string }[] };

/** A report as it is put to the AI. */
export function forTheAi(id: string, article: Article, alsoReported: readonly Article[]): ReportForTheAi {
  return {
    id,
    outlet: outletOf(article),
    headline: article.title,
    summary: article.description || "",
    alsoReportedBy: alsoReported.map((other) => {
      const side = sideOf(other);
      return { outlet: outletOf(other), side: side ? SIDE_WORDS[side] : "not rated", headline: other.title };
    }),
  };
}

/**
 * What the page shows: the score (0 to 100, or null for an opinion or a report not scored yet), a few words for what it
 * rests on, its band, whether a score is still to come, the reasons, and the other newsrooms' reports.
 */
export function describe(article: Article, alsoReported: readonly Article[], scored: { score: number; reasons: string[] } | null): Reliability {
  const listed = alsoReported.slice(0, MAX_LISTED).map((other) => {
    const lean = leanOf(other.sourceUrl || "", other.url || "");
    return { source: outletOf(other), leanLabel: lean ? LEAN_LABELS[lean] : null, title: other.title, url: other.url, publishedAt: other.publishedAt || "" };
  });
  const shown = { alsoReported: listed, alsoCount: alsoReported.length, note: NOT_A_VERDICT, how: null, pending: false, blindspot: blindspotOf(article, alsoReported) };
  if (isOpinion(article)) return { ...shown, score: null, label: "Opinion", band: "none", reasons: [OPINION], blindspot: null };
  const sides = new Set([sideOf(article), ...alsoReported.map(sideOf)].filter(Boolean));
  const restsOn = alsoReported.length === 0 ? "Single report" : alsoReported.length >= WIDELY || sides.size === 3 ? "Widely corroborated" : "Corroborated";
  if (!scored) return { ...shown, score: null, label: restsOn, band: "none", pending: true, reasons: [NOT_SCORED_YET] };
  const band = scored.score >= STRONG_FROM ? "strong" : scored.score < WEAK_BELOW ? "weak" : "plain";
  return { ...shown, score: scored.score, label: restsOn, band, reasons: [...scored.reasons], how: HOW };
}
