// One teen, for the parent or guardian who supervises them (lib/accounts/teens.ts): the time they spent, and the limits.
// Nobody else can open it, and it has nothing of what they said or to whom.
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { endSupervisionAction, teenLimitsAction } from "@/app/family-actions";
import { QuietZone } from "@/components/settings/quiet-zone";
import { ActionForm } from "@/components/shell/action-form";
import { requireViewer } from "@/lib/accounts/session";
import { DAILY_CHOICES, WEEKLY_CHOICES, teenFor } from "@/lib/accounts/teens";

export const metadata: Metadata = { title: "Family" };
export const dynamic = "force-dynamic";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const words = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`);
const dayName = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

export default async function TeenPage({ params }: PageProps<"/you/family/[teen]">) {
  const viewer = await requireViewer("/you/family");
  const found = await teenFor(viewer.id, (await params).teen);
  if (!found) notFound();
  const name = found.teen.displayName || `@${found.teen.username}`;
  const most = Math.max(1, ...found.spent.days.map((one) => one.minutes));
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-2xl">{name}</h1>
      <section aria-label="Time spent" className="mt-4" data-teen-time>
        <p className="text-3xl font-semibold tabular-nums">{words(found.spent.today)}</p>
        <p className="text-sm text-ink-soft">today · {words(found.spent.week)} in the last 7 days</p>
        <ol className="mt-3 flex h-24 items-end gap-2" aria-label="Each of the last seven days">
          {[...found.spent.days].reverse().map((one) => (
            <li key={one.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" aria-label={`${dayName(one.day)}: ${words(one.minutes)}`}>
              <span className="w-full rounded-t bg-brand" style={{ height: `${Math.round((one.minutes / most) * 70)}%` }} aria-hidden="true" />
              <span className="text-xs text-ink-soft" aria-hidden="true">{dayName(one.day)}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="teen-limits" className="mt-6 border-t border-rule pt-4">
        <h2 id="teen-limits" className="font-semibold">Limits</h2>
        <ActionForm action={teenLimitsAction} submitLabel="Save" className="mt-2 space-y-3" resetOnSuccess={false}>
          <input type="hidden" name="teenId" value={found.teenId} />
          <label className="flex items-center justify-between gap-3">
            <span>A day</span>
            <select name="daily" defaultValue={found.dailyMinutes ?? ""} className="field w-auto py-1">
              <option value="">No limit</option>
              {DAILY_CHOICES.map((minutes) => <option key={minutes} value={minutes}>{words(minutes)}</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span>A week</span>
            <select name="weekly" defaultValue={found.weeklyMinutes ?? ""} className="field w-auto py-1">
              <option value="">No limit</option>
              {WEEKLY_CHOICES.map((minutes) => <option key={minutes} value={minutes}>{words(minutes)}</option>)}
            </select>
          </label>
          <fieldset>
            <legend className="mb-1">Hours it can be used</legend>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <select name="from" defaultValue={found.allowedFrom ?? ""} aria-label="From" className="field w-auto py-1">
                <option value="">Any hour</option>
                {HOURS.map((hour) => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>)}
              </select>
              <span>to</span>
              <select name="to" defaultValue={found.allowedTo ?? ""} aria-label="To" className="field w-auto py-1">
                <option value="">Any hour</option>
                {HOURS.map((hour) => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>)}
              </select>
              <QuietZone saved={found.zone} name="zone" />
            </div>
          </fieldset>
        </ActionForm>
        <p className="hint mt-2">The You screen stays open whatever the limits, because the panic button is on it.</p>
      </section>

      <details className="mt-6 border-t border-rule pt-4">
        <summary className="link cursor-pointer">Stop supervising</summary>
        <p className="mt-2 text-sm">{name}&apos;s account closes until an adult agrees for it again.</p>
        <ActionForm action={endSupervisionAction} submitLabel="Stop supervising" submitClassName="button mt-2" resetOnSuccess={false}>
          <input type="hidden" name="teenId" value={found.teenId} />
        </ActionForm>
      </details>
    </div>
  );
}
