// One set of status marks for the whole app (the owner, 7 November 2026: "use one consistent set of status icons
// app-wide"): something waiting to be sent, a clock; being sent, the clock's hand turning; sent, a tick in the app's
// green (--brand, #08753a); not sent, an exclamation mark in a circle in the theme's error red (--danger), with "Tap to
// retry" beside it where it can be tried again; and something kept for reading offline, an arrow while it comes and a
// filled tick once it is kept. What each means is said to screen readers. (No hooks: pages drawn on the site use it too.)
export type Status = "waiting" | "sending" | "sent" | "failed" | "downloading" | "downloaded";

const SAID: Record<Status, string> = {
  waiting: "Waiting to send",
  sending: "Sending",
  sent: "Sent",
  failed: "Not sent",
  downloading: "Downloading",
  downloaded: "Kept on this phone",
};

const TONE: Record<Status, string> = {
  waiting: "text-ink-soft",
  sending: "text-ink-soft",
  sent: "text-[color:var(--brand)]",
  failed: "text-[color:var(--danger)]",
  downloading: "text-ink-soft",
  downloaded: "text-[color:var(--brand)]",
};

const line = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function StatusIcon({ status, className = "h-4 w-4", label }: { status: Status; className?: string; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} shrink-0 ${TONE[status]}`} role="img" aria-label={label ?? SAID[status]} data-status={status}>
      {status === "waiting" || status === "sending" ? (
        <>
          <circle cx="12" cy="12" r="8.5" {...line} />
          <g className={status === "sending" ? "status-turning" : undefined}>
            <path d="M12 7.5V12l3 2" {...line} />
          </g>
        </>
      ) : status === "sent" ? (
        <path d="M5 12.5l4.5 4.5L19 7.5" {...line} strokeWidth={2.4} />
      ) : status === "failed" ? (
        <>
          <circle cx="12" cy="12" r="10" fill="currentColor" />
          <path d="M12 6.8v6.4" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" />
          <circle cx="12" cy="16.9" r="1.4" fill="#fff" />
        </>
      ) : status === "downloading" ? (
        <path d="M12 4.5v10.5M7.5 10.5 12 15l4.5-4.5M5.5 19.5h13" {...line} />
      ) : (
        <>
          <circle cx="12" cy="12" r="10" fill="currentColor" />
          <path d="M7.5 12.3l3 3 6-6.3" stroke="#fff" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}
