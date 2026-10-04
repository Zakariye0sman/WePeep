"use client";

// The feedback form's own parts: how much has been written, and whether it is being written in the installed app
// (the page cannot tell the server that itself: it is the same page either way).
import { useState, useSyncExternalStore } from "react";

const never = () => () => undefined;

export function FeedbackMessage({ max }: { max: number }) {
  const [length, setLength] = useState(0);
  const inApp = useSyncExternalStore(never, () => document.documentElement.dataset.app === "1", () => false);
  return (
    <div>
      <label htmlFor="feedback-message" className="label">Your feedback</label>
      <textarea id="feedback-message" name="message" className="field" rows={7} maxLength={max} required onChange={(event) => setLength(event.target.value.length)} />
      <p className="hint mt-1" aria-live="polite">{length > max * 0.8 ? `${max - length} characters left.` : "What happened, and what you expected. The more exact, the easier it is to put right."}</p>
      <input type="hidden" name="fromApp" value={inApp ? "1" : ""} />
    </div>
  );
}
