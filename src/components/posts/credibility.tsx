// The labels that say where a post comes from (lib/posts/credibility.ts): who reported it (a verified reporter, or an
// unverified eyewitness), whether it is firsthand, analysis or opinion (lib/posts/labels.ts), where its pictures and
// videos were made (on scene, or uploaded: lib/posts/capture.ts), whether they were made with AI, and whether a
// moderator added context. On cards, a post's page, and the clips (`tone` "dark", over a picture). Its label (Verified,
// Unverified...) is apart from these, first: components/posts/status-label.tsx. In the page's language (useT): a client
// part, so that the clips, drawn in the browser, have it as the cards do.
"use client";

import { TickMark } from "@/components/shell/marks";
import Link from "next/link";

import { useT } from "@/components/shell/language";

import { reporterLabel } from "@/lib/posts/credibility";
import { labelWords, STANCE_MEANING, STANCE_WORDS, type PostStatus, type Stance } from "@/lib/posts/labels";
import type { Capture } from "@/lib/posts/capture";

/**
 * `reporter`: whether to say who reported it, verified or not. Not on a card (the owner, 7 November 2026: "Unverified"
 * was said twice there, with the post's label, and a verified reporter's tick twice, with the one beside the name); on a
 * post's own page and the clips, yes. `stance`: given where nothing else says it (the clips): a card and a post's page
 * say it in the line of what it is (lib/site/format.ts kindWord).
 */
export function SourceLabels({ verifiedAs, officialAs = null, ai, context = false, status, stance = null, capture = null, reporter: sayReporter = true, local = false, tone = "light", className = "" }: {
  verifiedAs: string | null | undefined;
  /** An official account (police, a fire service, a council: scripts/set-official.ts): said first. */
  officialAs?: string | null;
  ai: boolean;
  context?: boolean;
  /** Its label: an opinion whose label already says "Opinion" is not said so twice. */
  status?: PostStatus;
  stance?: Stance | null;
  capture?: Capture | null;
  reporter?: boolean;
  /** Its reporter lives in its place, and chose to say so (lib/posts/lives-here.ts). */
  local?: boolean;
  tone?: "light" | "dark";
  className?: string;
}) {
  const t = useT();
  const reporter = reporterLabel(verifiedAs);
  const chip = tone === "dark" ? "rounded-full px-2 py-1" : "";
  const plain = tone === "dark" ? "bg-white/20 text-white" : "text-ink-soft";
  const strong = tone === "dark" ? "bg-brand text-white" : "text-brand-ink";
  const showStance = stance !== null && !(status && labelWords(status, stance) === "Opinion");
  // (nothing to say: no line at all)
  if (!officialAs && !sayReporter && !showStance && !capture && !ai && !context && !local) return null;
  return (
    <p className={`flex flex-wrap items-center gap-2 text-xs ${tone === "dark" ? "font-semibold" : "font-medium"} ${className}`} data-source-labels={tone}>
      {officialAs ? <span className={`${chip} ${strong}`} title="An official account: the public body itself, confirmed by WePeep." data-official>{t("Official: {name}", { name: officialAs })}</span> : null}
      {sayReporter ? (
        <span className={`${chip} ${reporter.verified ? strong : plain}`} title={reporter.why}>
          {reporter.verified ? <><TickMark />{" "}</> : ""}
          {t(reporter.words)}
        </span>
      ) : null}
      {showStance ? <span className={`${chip} ${plain}`} title={STANCE_MEANING[stance]} data-stance={stance.toLowerCase()}>{t(STANCE_WORDS[stance])}</span> : null}
      {capture ? <span className={`${chip} ${capture.kind === "on-scene" ? strong : plain}`} title={capture.why} data-captured={capture.kind}>{t(capture.words)}</span> : null}
      {local ? <span className={`${chip} ${plain}`} title={t("Its reporter lives in this place, and chose to say so. Their own word.")} data-lives-here>{t("Lives here")}</span> : null}
      {ai ? <span className={`${chip} ${tone === "dark" ? "bg-amber-300 text-black" : "text-[color:var(--unverified-ink)]"}`} title="Its pictures or videos were made or changed with AI.">{t("Made with AI")}</span> : null}
      {context ? <span className={`${chip} ${tone === "dark" ? "bg-white text-black" : "text-ink"}`} title="A moderator added context to it, after it was reported as false or misleading.">{t("Context added")}</span> : null}
    </p>
  );
}

type Copied = { original?: { post: { id: string; removedAt: Date | null; author: { username: string | null; displayName: string | null } } | null } | null };

/**
 * Footage someone else posted first (lib/media/originals.ts: the same file, posted earlier by another reporter): who,
 * with a link to their post. The owner's spec: "flag re-uploads of someone else's video and credit the original
 * reporter". Nothing when its files are its author's own, or the first post is gone.
 */
export function FirstPosted({ media, className = "" }: { media: readonly Copied[]; className?: string }) {
  const t = useT();
  const first = media.map((file) => file.original?.post).find((post) => post && !post.removedAt);
  if (!first) return null;
  const who = first.author.displayName || (first.author.username ? `@${first.author.username}` : "another reporter");
  return (
    <p className={`text-sm text-ink-soft ${className}`} data-first-posted={first.id}>
      {t("Footage first posted by")}{" "}
      <Link href={`/post/${first.id}`} className="font-semibold text-ink hover:underline">
        {who}
      </Link>
    </p>
  );
}
