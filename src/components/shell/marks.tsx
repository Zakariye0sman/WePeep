// A tick and a cross drawn in the app's one icon style (stroke 2), in place of the characters ✓ and ✕ (CLAUDE.md: no
// emoji or symbols as icons). Plain drawings with no hooks, so the server and the phone can both use them.

export function TickMark({ className = "inline h-3.5 w-3.5 align-[-2px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

export function CrossMark({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
