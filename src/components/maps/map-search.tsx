"use client";

// Searching the Discover map for a place, as Snap Map has it (the owner, 7 November 2026): the places whose name begins
// with what is typed, from two letters (lib/search/suggest.ts); one chosen, the map goes there, or, for a place with no
// spot on the map yet, its page opens. Up and down choose, Enter goes, Escape closes the list.
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { SearchIcon } from "@/components/search/search-field";
import { useT } from "@/components/shell/language";
import type { Suggestions } from "@/lib/search/suggest";

type Place = Suggestions["places"][number];

export function MapSearch({ onPlace }: { onPlace: (place: { latitude: number; longitude: number }) => void }) {
  const t = useT();
  const router = useRouter();
  const list = useId();
  const [typed, setTyped] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [at, setAt] = useState(-1);
  const [open, setOpen] = useState(false);
  const asked = useRef("");
  /** The place just chosen: its name, written into the box, is not a new search (the list stays shut). */
  const chosen = useRef("");
  useEffect(() => {
    const said = typed.trim();
    if (said.length < 2 || said === chosen.current) return;
    const timer = setTimeout(() => {
      asked.current = said;
      void fetch(`/api/search/suggest?q=${encodeURIComponent(said)}`, { cache: "no-store" })
        .then((answer) => (answer.ok ? (answer.json() as Promise<Suggestions>) : null))
        .then((found) => {
          if (!found || asked.current !== said) return;
          setPlaces(found.places);
          setAt(-1);
          setOpen(true);
        })
        .catch(() => undefined);
    }, 200);
    return () => clearTimeout(timer);
  }, [typed]);
  const go = (place: Place) => {
    setOpen(false);
    chosen.current = place.name;
    setTyped(place.name);
    if (place.latitude !== null && place.longitude !== null) onPlace({ latitude: place.latitude, longitude: place.longitude });
    else router.push(`/discover/${place.slug}`);
  };
  const shown = open && typed.trim().length >= 2 && places.length > 0;
  return (
    <div className="relative w-72 max-w-full" data-map-search data-online-only="Searching the map needs a connection.">
      <SearchIcon />
      <input
        type="search"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(event) => {
          if (!shown) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setAt((now) => Math.min(places.length - 1, now + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setAt((now) => Math.max(-1, now - 1));
          } else if (event.key === "Escape") {
            setOpen(false);
          } else if (event.key === "Enter") {
            event.preventDefault();
            go(places[Math.max(0, at)]);
          }
        }}
        autoComplete="off"
        placeholder={t("Search the map")}
        aria-label={t("Search the map for a place")}
        className="field field-search bg-paper shadow-md"
        role="combobox"
        aria-expanded={shown}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={shown && at >= 0 ? `${list}-${at}` : undefined}
      />
      {shown ? (
        <ul id={list} role="listbox" aria-label={t("Places")} className="absolute inset-x-0 top-full mt-1 overflow-hidden rounded-2xl border border-rule bg-raised shadow-lg">
          {places.map((place, index) => (
            <li key={place.slug} id={`${list}-${index}`} role="option" aria-selected={index === at}>
              <button type="button" className={`block w-full px-4 py-3 text-left ${index === at ? "bg-surface" : "hover:bg-surface"}`} onMouseDown={(event) => event.preventDefault()} onClick={() => go(place)}>
                {place.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
