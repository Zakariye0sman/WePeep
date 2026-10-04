// A news report's Reliability as it is said everywhere: the number, as "55% reliable" (the owner's wording). What the
// score rests on (a single report, corroborated, widely corroborated) is said in the window the score opens, with the
// reasons. Never a colour alone, and never a number the AI did not give.
import type { Reliability } from "@/lib/news/types";

type Shown = Pick<Reliability, "score" | "label" | "band" | "pending">;

export function scoreWords(reliability: Shown): string {
  if (reliability.score !== null) return `${reliability.score} percent reliable, ${reliability.label.toLowerCase()}`;
  return reliability.pending ? "Reliability: not scored yet" : `${reliability.label}: not scored`;
}

const TONE: Record<Shown["band"], string> = {
  strong: "border-brand text-brand-ink",
  plain: "border-rule-strong text-ink",
  weak: "border-[color:var(--disputed-ink)] text-[color:var(--disputed-ink)]",
  none: "border-rule-strong text-ink-soft",
};

export function NewsScore({ reliability, className = "" }: { reliability: Shown; className?: string }) {
  return (
    <span className={`inline-flex items-baseline gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-xs ${TONE[reliability.band]} ${reliability.pending ? "border-dashed" : ""} ${className}`}>
      {reliability.score !== null ? <span className="font-bold">{reliability.score}%</span> : null}
      <span className="text-ink-soft">{reliability.pending ? "Scoring…" : reliability.score !== null ? "reliable" : reliability.label}</span>
    </span>
  );
}
