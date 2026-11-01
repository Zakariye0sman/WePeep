// The weather warnings in force at a place (lib/places/official.ts): all of them on the place's own page, and at the
// top of Home, for someone's own place, only what is serious. They come in on their own (a Suspense around each), so a
// slow feed never holds up the page.
import { Until } from "@/components/maps/official-list";
import { RowIcon } from "@/components/shell/row-icon";
import { db } from "@/lib/db";
import { warningsFor } from "@/lib/places/official";

export async function OfficialWarnings({ place, seriousOnly = false, className = "" }: { place: { latitude: number; longitude: number }; seriousOnly?: boolean; className?: string }) {
  const { items, failed } = await warningsFor(place);
  const shown = seriousOnly ? items.filter((item) => item.serious) : items;
  // (on Home nothing is said of a source that could not be reached: Home is not where someone looks to see they are clear)
  const unsure = !seriousOnly && failed.length > 0;
  if (!shown.length && !unsure) return null;
  return (
    <aside aria-label="Official warnings" className={`rounded-2xl bg-surface p-3 text-sm ${className}`} data-official-warnings>
      {shown.length ? (
        <ul className="space-y-2">
          {shown.map((item) => (
            <li key={item.id} className="flex gap-2.5">
              <span className="text-danger"><RowIcon name="alert" /></span>
              <span className="min-w-0">
                <span className="block font-semibold">{item.title}</span>
                <span className="block text-ink-soft">
                  {item.until ? <><Until at={item.until} /> · </> : null}
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="link">{item.source}</a>
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {unsure ? <p className={shown.length ? "hint mt-2" : "hint"}>{failed.join(", ")} could not be reached just now, so this may not be complete.</p> : null}
    </aside>
  );
}

/** What is serious at someone's own place: the place they chose, never where they are. */
export async function WarningsAtHome({ userId, className }: { userId: string; className?: string }) {
  const me = await db.user.findUnique({ where: { id: userId }, select: { homeLocation: { select: { latitude: true, longitude: true } } } });
  const { latitude = null, longitude = null } = me?.homeLocation ?? {};
  if (latitude === null || longitude === null) return null;
  return <OfficialWarnings place={{ latitude, longitude }} seriousOnly className={className} />;
}
