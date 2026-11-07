"use client";

// "I saw this too" (the owner's spec, 29 October 2026): a witness saying they saw what a report shows. It counts towards
// the report's confidence meter, more when they were near, and never changes its label (lib/posts/corroboration.ts).
// Before it is said, the person may let their phone work out how near the report's place they are: only that distance
// is sent (components/camera/near.ts). Said again, it is taken back.
import { useT } from "@/components/shell/language";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { metresFrom } from "@/components/camera/near";
import { useViewer } from "@/components/shell/signed-in";
import { StatusIcon } from "@/components/shell/status-icon";
import { onTapsChange, queueTap, retryTap, tapOn } from "@/lib/outbox/taps";
import type { Position } from "@/lib/posts/capture";

export function CorroborateButton({ postId, said, witnesses, onScene, point, signedIn, mine = false }: {
  postId: string;
  /** Whether the person looking has said it already. */
  said: boolean;
  witnesses: number;
  onScene: number;
  /** The report's place on the map (its exact spot, where its reporter shared it), or null: no distance is asked. */
  point: Position | null;
  signedIn: boolean;
  /** The person looking reported it: they see how many say they saw it, and no button. */
  mine?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [now, setNow] = useState({ said, witnesses, onScene });
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const viewer = useViewer();
  // (said with no connection: kept on this phone with when it was tapped, a clock until it is sent, then a tick for a
  // moment; a red "!" and "Tap to retry" if the site would not take it: lib/outbox/taps.ts)
  const waiting = useSyncExternalStore(onTapsChange, () => tapOn("saw", postId)?.state ?? "", () => "");
  const before = useRef(waiting);
  const [justSent, setJustSent] = useState(false);
  useEffect(() => {
    const was = before.current;
    before.current = waiting;
    if (was !== "waiting" || waiting !== "") return;
    setJustSent(true);
    const done = setTimeout(() => setJustSent(false), 2000);
    return () => clearTimeout(done);
  }, [waiting]);

  async function send(near: boolean) {
    if (navigator.onLine === false && viewer) {
      const distance = near ? await metresFrom(point) : null;
      queueTap({ owner: viewer.id, kind: "saw", target: postId, want: !now.said, distance });
      setNow({ said: !now.said, witnesses: Math.max(0, now.witnesses + (now.said ? -1 : 1)), onScene: now.onScene });
      setAsking(false);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const distance = near ? await metresFrom(point) : null;
      const answer = await fetch(`/api/posts/${encodeURIComponent(postId)}/corroborate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ distance }) });
      const told = (await answer.json().catch(() => null)) as { said?: boolean; witnesses?: number; onScene?: number; error?: string } | null;
      if (!answer.ok || !told || told.said === undefined) throw new Error(told?.error ?? t("That could not be saved. Please try again."));
      setNow({ said: told.said, witnesses: told.witnesses ?? 0, onScene: told.onScene ?? 0 });
      setAsking(false);
      if (near && told.said && distance === null) setProblem(t("Your phone could not say how near you are, so it was said without that."));
      router.refresh();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : t("That could not be saved. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const count = now.witnesses ? `${now.witnesses === 1 ? t("1 person says they saw this") : t("{count} people say they saw this", { count: now.witnesses })}${now.onScene ? t(" ({count} on scene)", { count: now.onScene }) : ""}.` : t("Nobody has said they saw this yet.");
  return (
    <div data-acts data-corroborate>
      <p className="text-sm text-ink-soft">{count}</p>
      {mine ? null : !signedIn ? (
        <p className="mt-2 text-sm">
          <Link href={`/signin?callbackUrl=${encodeURIComponent(`/post/${postId}#context`)}`} className="link">{t("Sign in")}</Link> {t("if you saw it too.")}
        </p>
      ) : asking ? (
        <div className="mt-2 rounded-2xl bg-surface p-3 text-sm">
          <p className="font-semibold">{t("Were you there?")}</p>
          <p className="mt-1 text-ink-soft">{t("Your phone can work out how near you are to where it happened, and only the distance is sent: never where you are.")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="button button-small" disabled={busy} onClick={() => void send(true)}>{t("Yes: check how near I am")}</button>
            <button type="button" className="button button-small" disabled={busy} onClick={() => void send(false)}>{t("Just say I saw it")}</button>
            <button type="button" className="button button-small button-quiet" disabled={busy} onClick={() => setAsking(false)}>{t("Cancel")}</button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="button button-small mt-2"
          aria-pressed={now.said}
          disabled={busy}
          onClick={() => (now.said || !point ? void send(false) : setAsking(true))}
          title={t("Saying you saw it adds to how well supported it is. It never changes its label.")}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          {now.said ? t("You saw this: take it back") : t("I saw this too")}
        </button>
      )}
      {problem ? <p role="status" className="mt-2 text-sm">{problem}</p> : null}
      {waiting === "waiting" ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-ink-soft" data-tap-state="waiting"><StatusIcon status="waiting" className="h-3.5 w-3.5" />{t("Waiting to send")}</p>
      ) : waiting === "failed" ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-[color:var(--danger)]" data-tap-state="failed">
          <StatusIcon status="failed" className="h-3.5 w-3.5" />
          {tapOn("saw", postId)?.problem ?? t("Not sent.")}
          <button type="button" className="font-semibold underline" onClick={() => { const tap = tapOn("saw", postId); if (tap) retryTap(tap.id); }}>{t("Tap to retry")}</button>
        </p>
      ) : justSent ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-[color:var(--brand)]" data-tap-state="sent"><StatusIcon status="sent" className="h-3.5 w-3.5" />{t("Sent")}</p>
      ) : null}
    </div>
  );
}
