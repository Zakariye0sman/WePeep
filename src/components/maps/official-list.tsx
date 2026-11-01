"use client";

// What official bodies are saying, in the panel the map's "Official" button opens (lib/places/official.ts). A list
// first, and marks on the map for what has a spot: most weather warnings are for named areas and have none. It says
// when a source could not be reached, as an empty list would otherwise read as nothing to fear.
import { useEffect, useRef, useSyncExternalStore } from "react";

import type { OfficialItem, OfficialKind, OfficialReport } from "@/lib/places/official";

const PARTS: [OfficialKind, string][] = [
  ["warning", "Warnings"],
  ["closure", "Closed roads"],
  ["shelter", "Open shelters"],
  ["earthquake", "Earthquakes"],
];

const nothingChanges = () => () => {};
const WHEN: Intl.DateTimeFormatOptions = { weekday: "short", hour: "numeric", minute: "2-digit" };

/** When something ends, with its day (a storm can last days), by this phone's own clock; UTC only until the page runs. */
export function Until({ at }: { at: string }) {
  const end = new Date(at);
  const words = useSyncExternalStore(nothingChanges, () => end.toLocaleString(undefined, WHEN), () => `${end.toLocaleString("en-US", { ...WHEN, timeZone: "UTC" })} UTC`);
  return <>Until {words}</>;
}

function Item({ item, picked }: { item: OfficialItem; picked: boolean }) {
  const self = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (picked) self.current?.scrollIntoView({ block: "nearest" });
  }, [picked]);
  return (
    <li ref={self} className={`-mx-4 px-4 py-2 ${picked ? "bg-surface" : ""}`} data-official={item.kind}>
      <p className="font-semibold">{item.title}</p>
      {item.detail ? <p className="mt-0.5 line-clamp-3 text-sm">{item.detail}</p> : null}
      <p className="mt-0.5 text-sm text-ink-soft">
        {item.until ? <><Until at={item.until} /> · </> : null}
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="link">{item.source}</a>
      </p>
    </li>
  );
}

export function OfficialList({ report, picked }: { report: OfficialReport | null; picked: string | null }) {
  if (!report) return <p role="status" className="p-4 text-ink-soft">Asking&hellip;</p>;
  return (
    <div className="p-4">
      {report.failed.length ? <p role="alert" className="mb-3 rounded-2xl bg-surface p-3 text-sm">{report.failed.join(", ")} could not be reached just now, so this may not be complete.</p> : null}
      {report.items.length === 0 && !report.failed.length ? <p className="text-ink-soft">Nothing official for Minnesota right now.</p> : null}
      {PARTS.map(([kind, title]) => {
        const items = report.items.filter((item) => item.kind === kind);
        return items.length ? (
          <section key={kind} className="mb-4" aria-label={title}>
            <h3 className="kicker">{title}</h3>
            <ul className="mt-1">
              {items.map((item) => <Item key={item.id} item={item} picked={item.id === picked} />)}
            </ul>
          </section>
        ) : null;
      })}
      <p className="hint">Straight from official feeds, a few minutes old at most. In an emergency, call 911.</p>
    </div>
  );
}
