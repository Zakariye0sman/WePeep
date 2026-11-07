"use client";

// Before signing out, a word if anything written or tapped on this phone has not been sent (the owner, 7 November 2026:
// "Warn before logout ... if anything is unsent"): posts and comments in the outbox, likes, "I saw this too" and follows
// tapped with no connection, and messages. Nothing is lost by signing out (each waits, under its writer's name, until
// they sign in here again), but nothing of it is sent meanwhile: the person may choose to wait. The form inside is sent
// as it is once they say so.
import { useRef, useState, useSyncExternalStore } from "react";

import { useOutbox } from "@/components/composer/outbox";
import { useViewer } from "@/components/shell/signed-in";
import { mine } from "@/lib/outbox/logic";
import { onTapsChange, unsentTaps } from "@/lib/outbox/taps";
import { onPendingChange, pendingMessages } from "@/lib/messages/pending";

function subscribe(changed: () => void) {
  const one = onTapsChange(changed);
  const other = onPendingChange(changed);
  return () => {
    one();
    other();
  };
}

export function UnsentGuard({ children }: { children: React.ReactNode }) {
  const viewer = useViewer();
  const items = useOutbox();
  const me = viewer?.id ?? null;
  const elsewhere = useSyncExternalStore(subscribe, () => (me ? unsentTaps(me) + pendingMessages().filter((one) => one.owner === me).length : 0), () => 0);
  const unsent = (items ?? []).filter((item) => mine(item, me) && item.state !== "sent" && item.kind === "post").length + elsewhere;
  const [asking, setAsking] = useState(false);
  const agreed = useRef(false);
  const form = useRef<HTMLFormElement | null>(null);
  return (
    <div
      onSubmitCapture={(event) => {
        if (agreed.current || unsent === 0) return;
        event.preventDefault();
        event.stopPropagation();
        form.current = event.target as HTMLFormElement;
        setAsking(true);
      }}
    >
      {children}
      {asking ? (
        <div role="alertdialog" aria-label="Not sent yet" className="mt-3 rounded-2xl bg-surface p-4 text-sm" data-unsent-warning>
          <p className="font-semibold">{unsent === 1 ? "1 thing on this phone has not been sent yet." : `${unsent} things on this phone have not been sent yet.`}</p>
          <p className="mt-1 text-ink-soft">They stay on this phone if you sign out, but they are only sent once you sign in here again.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="button button-small"
              onClick={() => {
                agreed.current = true;
                form.current?.requestSubmit();
              }}
            >
              Sign out anyway
            </button>
            <button type="button" className="button button-small button-primary" onClick={() => setAsking(false)}>Stay signed in</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
