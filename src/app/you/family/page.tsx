// Family (lib/accounts/teens.ts). For an adult: the teens they supervise, and the code a teen gave them. For a teen: who
// supervises them, and what the limits are, so that nothing about it is hidden from them.
import type { Metadata } from "next";
import Link from "next/link";

import { agreeForTeenAction } from "@/app/family-actions";
import { InlineAvatar } from "@/components/people/avatar";
import { ActionForm } from "@/components/shell/action-form";
import { Chevron } from "@/components/shell/row-icon";
import { requireViewer } from "@/lib/accounts/session";
import { supervisionOf, teensOf, timeSpent } from "@/lib/accounts/teens";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Family" };
export const dynamic = "force-dynamic";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const minutesWords = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`);

export default async function FamilyPage() {
  const viewer = await requireViewer("/you/family");

  if (viewer.teen) {
    const mine = await supervisionOf(viewer.id);
    const spent = await timeSpent(viewer.id, mine?.zone ?? null);
    const parent = mine?.parent;
    const rows: [string, string][] = [
      ["Supervised by", parent ? parent.displayName || `@${parent.username}` : "Nobody"],
      ["Today", minutesWords(spent.today)],
      ["A day, at most", mine?.dailyMinutes ? minutesWords(mine.dailyMinutes) : "No limit"],
      ["A week, at most", mine?.weeklyMinutes ? minutesWords(mine.weeklyMinutes) : "No limit"],
      ["Hours", mine?.allowedFrom !== null && mine?.allowedFrom !== undefined ? `${String(mine.allowedFrom).padStart(2, "0")}:00 to ${String(mine.allowedTo).padStart(2, "0")}:00` : "Any hour"],
    ];
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="headline text-3xl app:sr-only">Family</h1>
        <dl className="divide-y divide-rule">
          {rows.map(([name, value]) => (
            <div key={name} className="flex items-center justify-between gap-3 py-3">
              <dt className="text-ink-soft">{name}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="hint mt-3">They can see the time you spend, and set these limits. They cannot read your messages. Your account is your own when you turn 17.</p>
      </div>
    );
  }

  const [teens, me] = await Promise.all([teensOf(viewer.id), db.user.findUnique({ where: { id: viewer.id }, select: { birthYear: true } })]);
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl app:sr-only">Family</h1>
      {teens.length ? (
        <ul className="-mx-4 mb-4">
          {teens.map((one) => (
            <li key={one.teenId}>
              <Link href={`/you/family/${one.teen.username}`} className="flex min-h-14 items-center gap-3 px-4 hover:bg-surface">
                <InlineAvatar person={one.teen} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{one.teen.displayName || `@${one.teen.username}`}</span>
                  <span className="block text-sm text-ink-soft">{minutesWords(one.spent.today)} today</span>
                </span>
                <Chevron />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <section aria-labelledby="family-agree">
        <h2 id="family-agree" className="font-semibold">Agree for your teen</h2>
        <p className="mt-1 text-sm text-ink-soft">Anyone under 17 needs a parent or guardian to agree. They will show you a code. By agreeing, you confirm you are their parent or guardian. You will see how long they use the app and can set limits. You cannot read their messages.</p>
        <ActionForm action={agreeForTeenAction} submitLabel="Agree" className="mt-3 space-y-2">
          {me?.birthYear === null ? (
            <fieldset>
              <legend className="label">When were you born?</legend>
              <div className="flex gap-2">
                <select name="birthMonth" required defaultValue="" aria-label="Month" className="field">
                  <option value="" disabled>Month</option>
                  {MONTHS.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}
                </select>
                <input name="birthYear" required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="Year" aria-label="Year" autoComplete="off" className="field w-28 shrink-0" />
              </div>
            </fieldset>
          ) : null}
          <label htmlFor="teen-code" className="label">Their code</label>
          <input id="teen-code" name="code" required maxLength={12} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="field font-mono tracking-widest" />
        </ActionForm>
      </section>
    </div>
  );
}
