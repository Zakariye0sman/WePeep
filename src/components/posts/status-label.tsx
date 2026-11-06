"use client";

// A post's label (lib/posts/labels.ts), the same wherever a post is shown: Verified, Unverified, Disputed or False, or
// "Opinion" for an opinion nobody has found disputed or false. Each has its own colour (the owner's spec: green
// verified, amber unverified, grey disputed) and its own shape, so none is told apart by colour alone. `tone` "dark":
// over a picture or a video (the clips), solid. `href`: where a tap on it goes (what is known about the post).
import Link from "next/link";

import { useT } from "@/components/shell/language";
import { labelWords, STANCE_MEANING, STATUS_MEANING, type PostStatus, type Stance } from "@/lib/posts/labels";

type Shown = PostStatus | "OPINION";

const SHAPE: Record<Shown, React.ReactNode> = {
  // a tick in a filled disc: checked and confirmed
  VERIFIED: (
    <>
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path d="M4.6 8.2l2.3 2.3 4.5-4.8" fill="none" stroke="var(--badge-bg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  // a clock: not confirmed yet
  UNVERIFIED: (
    <>
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8 4.8V8l2.2 1.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  // two arrows pulling apart: contested
  DISPUTED: <path d="M2 5.5h9M8.5 2.5l3 3-3 3M14 10.5H5M7.5 7.5l-3 3 3 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
  // a cross in a filled disc: shown to be false
  FALSE: (
    <>
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2" fill="none" stroke="var(--badge-bg)" strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  // a speech bubble: a view
  OPINION: <path d="M3 3h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7.5l-3 2.5V11H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />,
};

const TONE: Record<Shown, string> = {
  VERIFIED: "label-verified",
  UNVERIFIED: "label-unverified",
  DISPUTED: "label-disputed",
  FALSE: "label-false",
  OPINION: "label-opinion",
};

/** Which of the five a post shows. */
export function shownAs(status: PostStatus, stance: Stance | null): Shown {
  return labelWords(status, stance) === "Opinion" ? "OPINION" : status;
}

export function StatusLabel({ status, stance = null, tone = "light", href, className = "" }: { status: PostStatus; stance?: Stance | null; tone?: "light" | "dark"; href?: string; className?: string }) {
  const t = useT();
  const shown = shownAs(status, stance);
  const look = `badge ${TONE[shown]} ${tone === "dark" ? "label-solid" : ""} ${className}`;
  const inside = (
    <>
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
        {SHAPE[shown]}
      </svg>
      {t(labelWords(status, stance))}
    </>
  );
  const meaning = t(shown === "OPINION" ? STANCE_MEANING.OPINION : STATUS_MEANING[status]);
  return href ? (
    <Link href={href} className={`${look} hover:underline`} title={meaning} data-label={shown.toLowerCase()}>
      {inside}
    </Link>
  ) : (
    <span className={look} title={meaning} data-label={shown.toLowerCase()}>
      {inside}
    </span>
  );
}
