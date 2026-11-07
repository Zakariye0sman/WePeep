"use client";

// A person's scheduled posts, each with what can be done to it (lib/posts/scheduled.ts; the page is app/you/scheduled): when it
// will be published, in their own time; Publish now, Change the time, Cancel it (asked twice: what was written goes).
import { useT } from "@/components/shell/language";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { cancelScheduledAction, publishScheduledAction, rescheduleAction } from "@/app/actions";
import { EventWhen } from "@/components/posts/event-when";
import { excerpt } from "@/lib/site/format";

type Item = { id: string; publishAt: string; problem: string | null; headline: string | null; body: string; files: number };

/** A time as a "datetime-local" field holds it: the device's own time, to the minute. */
function asLocalInput(iso: string): string {
  const date = new Date(iso);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

export function ScheduledList({ items }: { items: Item[] }) {
  return (
    <ul className="mt-4 space-y-3 app:mt-0">
      {items.map((item) => (
        <ScheduledItem key={item.id} item={item} />
      ))}
    </ul>
  );
}

function ScheduledItem({ item }: { item: Item }) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [mode, setMode] = useState<"idle" | "time" | "cancel">("idle");
  const [when, setWhen] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const run = (work: () => Promise<void>) =>
    start(async () => {
      setProblem(null);
      try {
        await work();
      } catch {
        setProblem(t("That could not be done just now. Please try again."));
      }
    });

  return (
    <li className="card p-4" data-scheduled={item.id}>
      <p className="text-sm font-semibold text-brand-ink">{item.problem ? t("Could not be published") : <>{t("Publishes")} <EventWhen startsAt={item.publishAt} endsAt={null} /></>}</p>
      <p className="mt-1 font-semibold">{item.headline ?? excerpt(item.body, 90)}</p>
      {item.headline ? <p className="mt-1 text-sm text-ink-soft">{excerpt(item.body, 160)}</p> : null}
      {item.files ? <p className="mt-1 text-sm text-ink-soft">{item.files === 1 ? t("With 1 file") : t("With {count} files", { count: item.files })}</p> : null}
      {item.problem ? <p className="error mt-2 text-sm">{item.problem}</p> : null}
      {mode === "time" ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1">
            <span className="label">{t("Publish at")}</span>
            <input type="datetime-local" className="field" value={when} onChange={(event) => setWhen(event.target.value)} />
          </label>
          <button
            type="button"
            className="button button-small button-primary"
            disabled={busy || !when}
            onClick={() =>
              run(async () => {
                const at = new Date(when);
                const result = await rescheduleAction(item.id, Number.isNaN(at.getTime()) ? when : at.toISOString());
                if (result.error) return setProblem(result.error);
                setMode("idle");
                router.refresh();
              })
            }
          >
            {t("Set")}
          </button>
          <button type="button" className="button button-small button-quiet" onClick={() => setMode("idle")}>{t("Keep the time")}</button>
        </div>
      ) : mode === "cancel" ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{t("Cancel this post? What you wrote goes.")}</span>
          <button type="button" className="button button-small" disabled={busy} onClick={() => run(async () => { await cancelScheduledAction(item.id); router.refresh(); })}>{t("Yes, cancel it")}</button>
          <button type="button" className="button button-small button-quiet" onClick={() => setMode("idle")}>{t("Keep it")}</button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="button button-small button-primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const result = await publishScheduledAction(item.id);
                if (result.url) return router.push(result.url);
                setProblem(result.error ?? t("That could not be published. Please try again."));
                router.refresh();
              })
            }
          >
            {busy ? t("Working…") : t("Publish now")}
          </button>
          <button type="button" className="button button-small" disabled={busy} onClick={() => { setWhen(asLocalInput(item.publishAt)); setMode("time"); }}>{t("Change the time")}</button>
          <button type="button" className="button button-small button-quiet" disabled={busy} onClick={() => setMode("cancel")}>{t("Cancel it")}</button>
        </div>
      )}
      {problem ? <p role="alert" className="error mt-2 text-sm">{problem}</p> : null}
    </li>
  );
}
