// "Developing", with Breaking's red dot pulsing beside it (lib/posts/developing.ts): on a report still changing. The
// pulse stops for anyone whose device asks for less motion (globals.css, .developing-dot). `tone` "dark": over a video.
export function DevelopingMark({ tone = "light", className = "" }: { tone?: "light" | "dark"; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${tone === "dark" ? "text-white" : "text-[color:var(--breaking)]"} ${className}`} data-developing title="Still changing: its reporter added to it, corrected it, or its label changed in the last two hours.">
      <span className="developing-dot" aria-hidden="true" />
      Developing
    </span>
  );
}
