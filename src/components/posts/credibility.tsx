// The labels that say where a post comes from (lib/posts/credibility.ts): who reported it (a verified reporter, or an
// unverified eyewitness), whether its pictures or videos were made with AI, and whether a moderator added context.
// On cards, a post's page, and the clips (`tone` "dark", over a picture).
import { reporterLabel } from "@/lib/posts/credibility";

export function SourceLabels({ verifiedAs, ai, context = false, tone = "light", className = "" }: { verifiedAs: string | null | undefined; ai: boolean; context?: boolean; tone?: "light" | "dark"; className?: string }) {
  const reporter = reporterLabel(verifiedAs);
  const chip = tone === "dark" ? "rounded-full px-2 py-0.5" : "rounded-full border px-2 py-0.5";
  return (
    <p className={`flex flex-wrap items-center gap-1.5 text-xs font-semibold ${className}`} data-source-labels>
      <span
        className={`${chip} ${reporter.verified ? (tone === "dark" ? "bg-brand text-white" : "border-brand text-brand-ink") : tone === "dark" ? "bg-white/20 text-white" : "border-rule-strong text-ink-soft"}`}
        title={reporter.why}
      >
        {reporter.verified ? "✓ " : ""}
        {reporter.words}
      </span>
      {ai ? <span className={`${chip} ${tone === "dark" ? "bg-amber-300 text-black" : "border-[color:var(--disputed-ink)] text-[color:var(--disputed-ink)]"}`} title="Its pictures or videos were made or changed with AI.">Made with AI</span> : null}
      {context ? <span className={`${chip} ${tone === "dark" ? "bg-white text-black" : "border-ink text-ink"}`} title="A moderator added context to it, after it was reported as false or misleading.">Context added</span> : null}
    </p>
  );
}
