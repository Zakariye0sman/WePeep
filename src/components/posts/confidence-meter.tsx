// How well supported a report is, as a bar and in words (lib/posts/confidence.ts): in its Context, under the label it
// explains (the label is the one verdict at the top of a post: the owner, 6 November 2026), never in place of it. What it counts is said under it ("2 independent sources · 3 witnesses (1 on scene)"); likes and views are not in it.
import type { Confidence } from "@/lib/posts/confidence";

export function ConfidenceMeter({ confidence, className = "" }: { confidence: Confidence; className?: string }) {
  return (
    <div className={className} data-confidence={confidence.score}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-semibold">{confidence.words}</span>
        <span className="text-ink-soft">{confidence.parts.length ? confidence.parts.join(" · ") : "Nothing independent behind it yet"}</span>
      </p>
      <div className={`support-bar mt-1 ${confidence.score < 50 ? "support-low" : ""}`} role="meter" aria-label="How well supported it is" aria-valuemin={0} aria-valuemax={100} aria-valuenow={confidence.score} aria-valuetext={confidence.words}>
        <span style={{ width: `${Math.max(2, confidence.score)}%` }} />
      </div>
    </div>
  );
}
