// Home's "Developing stories" (the owner's spec, 29 October 2026: "Developing stories shown instead of trending sounds"):
// the events something was added to in the last hours, the latest first, along the top of Breaking (lib/events,
// developingEvents). Never by how many looked at them.
import Link from "next/link";

import { plural, timeAgo } from "@/lib/site/format";
import { serverT } from "@/lib/site/i18n-server";

type Developing = { id: string; title: string; serious: boolean; updatedAt: Date; location: { name: string } | null; _count: { posts: number } };

export async function DevelopingEvents({ events, now }: { events: Developing[]; now: Date }) {
  if (events.length === 0) return null;
  const t = await serverT();
  return (
    <section aria-labelledby="developing-title" className="mt-4">
      <h2 id="developing-title" className="flex items-center gap-2 text-sm font-bold text-[color:var(--breaking)]">
        <span className="developing-dot" aria-hidden="true" />
        {t("Developing stories")}
      </h2>
      <ul className="-mx-4 mt-2 flex gap-3 overflow-x-auto px-4 pb-1">
        {events.map((event) => (
          <li key={event.id} className="w-60 shrink-0">
            <Link href={`/events/${event.id}`} className="card block h-full p-3 hover:border-rule-strong">
              <p className="line-clamp-2 font-semibold">{event.title}</p>
              <p className="mt-1 text-xs text-ink-soft">
                {event.serious ? <strong className="text-[color:var(--breaking)]">Serious · </strong> : null}
                {event.location ? `${event.location.name} · ` : ""}
                {plural(event._count.posts, "report")} · {timeAgo(event.updatedAt, now)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
