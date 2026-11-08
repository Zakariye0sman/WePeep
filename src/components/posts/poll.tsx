"use client";

// A poll in a post (lib/posts/polls.ts): its answers to choose from, for someone in the app who can still answer; otherwise
// how many chose each, as bars, with their own answer marked. How long it has left, or "Final results". Who chose what
// is never shown. Answering is the app's: the website shows the results.
import { TickMark } from "@/components/shell/marks";
import { useT } from "@/components/shell/language";
import { useEffect, useState } from "react";

import { buzz } from "@/components/shell/haptics";
import { inTheApp, signInFor } from "@/components/clips/heart-burst";
import { timeLeft, type PollView } from "@/lib/posts/poll-rules";
import { useViewer } from "@/components/shell/signed-in";

/** A poll as a card or a post's page has it, from the server. */
export type CardPoll = { id: string; closesAt: Date | string | null; options: { id: string; text: string; _count: { votes: number } }[] };

function viewOf(poll: CardPoll): PollView {
  const options = poll.options.map((option) => ({ id: option.id, text: option.text, votes: option._count.votes }));
  // (a post's poll always closes; one without a time, which only a group's is, shows as closed)
  const closesAt = new Date(poll.closesAt ?? 0).toISOString();
  return { id: poll.id, closesAt, open: new Date(closesAt).getTime() > Date.now(), total: options.reduce((sum, option) => sum + option.votes, 0), options, mine: null };
}

const votesWord = (count: number) => (count === 1 ? "1 vote" : `${count.toLocaleString("en-GB")} votes`);

export function PollBlock({ poll, authorId }: { poll: CardPoll; authorId: string }) {
  const t = useT();
  const viewer = useViewer();
  const [view, setView] = useState<PollView>(() => viewOf(poll));
  /** Whether the person's own answer is known yet (someone signed in, in the app: asked of the site). */
  const [known, setKnown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!viewer || !inTheApp()) return;
    let live = true;
    fetch(`/api/polls/${encodeURIComponent(poll.id)}`, { cache: "no-store" })
      .then((answer) => (answer.ok ? (answer.json() as Promise<PollView>) : null))
      .then((fresh) => {
        if (!live) return;
        if (fresh) setView(fresh);
        setKnown(true);
      })
      .catch(() => live && setKnown(true));
    return () => {
      live = false;
    };
  }, [poll.id, viewer]);

  const own = viewer?.id === authorId;
  const asking = Boolean(viewer) && !own && view.open && view.mine === null;

  async function answer(optionId: string) {
    if (busy) return;
    if (!viewer) return window.location.assign(signInFor());
    setBusy(true);
    setProblem(null);
    try {
      const sent = await fetch(`/api/polls/${encodeURIComponent(poll.id)}/answer`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ optionId }) });
      const said = (await sent.json().catch(() => null)) as (PollView & { error?: string }) | null;
      if (!sent.ok || !said || said.error) throw new Error(said?.error ?? t("That answer could not be given just now. Please try again."));
      buzz("tap");
      setView(said);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2" data-poll={poll.id}>
      {asking ? (
        // (in the app: the answers to choose from, once the person's own answer is known to be none; on the website
        // the results, below, since answering is the app's)
        <div className="space-y-2" data-acts>
          {view.options.map((option) => (
            <button key={option.id} type="button" className="button w-full justify-center" disabled={!known || busy} onClick={() => void answer(option.id)}>
              {option.text}
            </button>
          ))}
        </div>
      ) : null}
      <ol className={`space-y-1.5 ${asking ? "app:hidden" : ""}`} aria-label={t("How people answered")}>
        {view.options.map((option) => {
          const share = view.total ? Math.round((option.votes / view.total) * 100) : 0;
          const chosen = view.mine === option.id;
          return (
            <li key={option.id} className="relative overflow-hidden rounded-2xl bg-surface">
              <span className={`absolute inset-y-0 left-0 ${chosen ? "bg-brand/25" : "bg-surface"}`} style={{ width: `${share}%` }} aria-hidden="true" />
              <span className="relative flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className={chosen ? "font-semibold" : ""}>
                  {option.text}
                  {chosen ? <span className="sr-only">{t(" (your answer)")}</span> : null}
                  {chosen ? <span aria-hidden="true"> <TickMark /></span> : null}
                </span>
                <span className="tabular-nums text-ink-soft">{share}%</span>
              </span>
            </li>
          );
        })}
      </ol>
      {/* (how long it has left is worked out on the server and again here a moment later: the two may differ by a minute) */}
      <p className="text-xs text-ink-soft" suppressHydrationWarning>
        {votesWord(view.total)} · {view.open ? timeLeft(view.closesAt) : t("Final results")}
      </p>
      {problem ? <p role="alert" className="error text-sm">{problem}</p> : null}
    </div>
  );
}
