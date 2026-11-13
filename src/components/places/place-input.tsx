"use client";

// Where something is, filled in as it is typed (the owner, 13 November 2026: "people should not have to type out the
// entire address or place to get an outcome: it should already know ... it's precognitive"). One box for every place in
// the app: the composer, the camera, a sound report, Ask nearby, Settings, joining, the map's search.
//   - Before anything is typed: the town the phone is in now (only where the phone already lets WePeep know where it is:
//     nothing is asked, and only its town's name comes back: `hereNow`), their own place, where they posted from lately,
//     and the places near their own (app/api/places/suggest).
//   - As they type: the places on WePeep and the United States' cities and towns that the letters begin, the nearest
//     first; where the phone may say where it is, sorted by that, on the phone (its position is never sent for this).
//   - Up and down choose, Enter takes, Escape closes; with no connection, the places it was given are filtered here.
// And where something happened is guessed (`useGuessedPlace`): the composer, the camera and a sound report start from the
// town the phone is in now, in place of the person's own place, and say so.
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { nearestPlaceAction } from "@/app/actions";
import { useT } from "@/components/shell/language";
import type { PlaceSuggestion } from "@/app/api/places/suggest/route";
import { kmBetween, type Position } from "@/lib/places/news-map";

type Shown = PlaceSuggestion | { label: string; why: "here"; km: null; state: null; latitude: number | null; longitude: number | null; slug: null };

/** Where the phone is, if it already lets this site know (never asked here), or null. */
async function phoneSpot(): Promise<Position | null> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator) || !navigator.permissions) return null;
  const allowed = await navigator.permissions.query({ name: "geolocation" as PermissionName }).then((state) => state.state === "granted").catch(() => false);
  if (!allowed) return null;
  return new Promise((done) => navigator.geolocation.getCurrentPosition((spot) => done({ latitude: spot.coords.latitude, longitude: spot.coords.longitude }), () => done(null), { enableHighAccuracy: false, maximumAge: 10 * 60_000, timeout: 8000 }));
}

/** A position rounded to two decimal places (about a kilometre): all of it that leaves the phone to find its town. */
export const aboutAKilometre = (spot: Position): Position => ({ latitude: Math.round(spot.latitude * 100) / 100, longitude: Math.round(spot.longitude * 100) / 100 });

/** The town the phone is in now, by name (its position rounded to about a kilometre here, before it is sent, and not
 *  kept: lib/places/geocode.ts), where the phone already lets WePeep know where it is; or null. Asked once a visit. The
 *  position itself (`spot`) stays on the phone. */
let hereAsked: Promise<{ name: string | null; spot: Position | null }> | null = null;
export function hereNow(): Promise<{ name: string | null; spot: Position | null }> {
  hereAsked ??= phoneSpot().then(async (spot) => {
    if (!spot) return { name: null, spot: null };
    const rough = aboutAKilometre(spot);
    const found = await nearestPlaceAction(rough.latitude, rough.longitude).catch(() => ({ name: undefined }));
    return { name: found.name ?? null, spot };
  });
  return hereAsked;
}

/**
 * Where something happened, guessed (the owner, 13 November 2026: "it should already know"): the town the phone is in
 * now, where it already lets WePeep know, in place of their own place or an empty box. Never once the place is theirs
 * (`keep`: typed, chosen, or brought back from a draft or a post), and not at all where `skip` (a reply). `guessed`:
 * whether the place in the box is the guess, to say so (`GuessedHint`).
 */
export function useGuessedPlace(setPlace: (update: (was: string) => string) => void, homePlace: string | null, skip = false) {
  const kept = useRef(false);
  const [guessed, setGuessed] = useState(false);
  useEffect(() => {
    if (skip) return;
    let live = true;
    void hereNow().then(({ name }) => {
      if (!live || !name || kept.current) return;
      setPlace((was) => {
        if (was && was !== homePlace) return was;
        if (name !== was) setGuessed(true);
        return name;
      });
    });
    return () => {
      live = false;
    };
  }, [skip, homePlace, setPlace]);
  const keep = useCallback(() => {
    kept.current = true;
    setGuessed(false);
  }, []);
  return { guessed, keep };
}

/** The line under a guessed place. */
export function GuessedHint({ className = "hint mt-1" }: { className?: string }) {
  const t = useT();
  return <p className={className} data-place-guessed>{t("Filled in from where you are now. Change it if that is not where it happened.")}</p>;
}

export function PlaceInput({
  id,
  name,
  value,
  onChange,
  onPick,
  fallback = [],
  placeholder,
  required = false,
  invalid = false,
  describedBy,
  label,
  className = "field",
}: {
  id: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  /** A suggestion was chosen (with where it is, when that is known). */
  onPick?: (place: Shown) => void;
  /** The places to filter here when there is no connection. */
  fallback?: string[];
  placeholder?: string;
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Its name for a screen reader, where no label is beside it. */
  label?: string;
  className?: string;
}) {
  const t = useT();
  const list = useId();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const [found, setFound] = useState<Shown[]>([]);
  /** What was typed when `found` was asked for. */
  const [foundFor, setFoundFor] = useState("");
  const [here, setHere] = useState<{ name: string | null; spot: Position | null }>({ name: null, spot: null });
  const asked = useRef("");

  // (what to suggest for what is typed: asked a moment after the typing stops)
  useEffect(() => {
    if (!open) return;
    const typed = value.trim();
    const timer = setTimeout(() => {
      asked.current = typed;
      fetch(`/api/places/suggest?q=${encodeURIComponent(typed)}`, { cache: "no-store" })
        .then((answer) => (answer.ok ? (answer.json() as Promise<{ places: PlaceSuggestion[] }>) : null))
        .then((got) => {
          if (asked.current !== typed) return;
          const places = got?.places ?? fallback.filter((one) => one.toLowerCase().startsWith(typed.toLowerCase())).slice(0, 8).map((label) => ({ label, why: "known" as const, km: null, state: null, latitude: null, longitude: null, slug: null }));
          setFound(places);
          setFoundFor(typed);
          setAt(-1);
        })
        .catch(() => {
          setFound(fallback.filter((one) => one.toLowerCase().startsWith(typed.toLowerCase())).slice(0, 8).map((label) => ({ label, why: "known" as const, km: null, state: null, latitude: null, longitude: null, slug: null })));
          setFoundFor(typed);
        });
    }, typed ? 150 : 0);
    return () => clearTimeout(timer);
  }, [value, open]); // eslint-disable-line react-hooks/exhaustive-deps

  // (the town the phone is in, once, the first time the box is opened)
  useEffect(() => {
    if (!open) return;
    let live = true;
    void hereNow().then((now) => {
      if (live) setHere(now);
    });
    return () => {
      live = false;
    };
  }, [open]);

  const typed = value.trim().toLowerCase();
  // (only what still fits what is typed: an answer for fewer letters is not left in the way while the next one comes)
  const fitting = foundFor.toLowerCase() === typed ? found : found.filter((one) => one.label.toLowerCase().includes(typed.split(",")[0].trim()));
  // (where the phone is stays on the phone: it is given to whoever chose it here, a map to go there, and sent nowhere)
  const withHere: Shown[] = here.name && (!typed || here.name.toLowerCase().startsWith(typed)) ? [{ label: here.name, why: "here", km: null, state: null, latitude: here.spot?.latitude ?? null, longitude: here.spot?.longitude ?? null, slug: null }, ...fitting.filter((one) => one.label !== here.name)] : fitting;
  // (where the phone may say where it is, the nearest first, sorted here: its position is never sent for this)
  const shown = here.spot
    ? [...withHere].sort((one, other) => {
        const rank = (place: Shown) => (place.why === "here" ? -1 : place.latitude !== null && place.longitude !== null ? kmBetween(here.spot!, { latitude: place.latitude, longitude: place.longitude }) : 1e6);
        return rank(one) - rank(other);
      })
    : withHere;
  const visible = open && shown.length > 0 && !(shown.length === 1 && shown[0].label === value.trim());

  const detail = (place: Shown) => {
    if (place.why === "here") return t("Where you are now");
    if (place.why === "home") return t("Your place");
    if (place.why === "recent") return t("You posted from here");
    const far = place.km === null ? null : place.km < 1 ? t("Under 1 km away") : t("{km} km away", { km: Math.round(place.km) });
    return [place.state, far].filter(Boolean).join(" · ");
  };
  const pick = (place: Shown) => {
    onChange(place.label);
    onPick?.(place);
    setOpen(false);
  };

  return (
    <div className="relative" data-place-input>
      <input
        id={id}
        name={name}
        className={className}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(event) => {
          if (!visible) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setAt((now) => Math.min(shown.length - 1, now + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setAt((now) => Math.max(-1, now - 1));
          } else if (event.key === "Escape" || event.key === "Tab") {
            setOpen(false);
          } else if (event.key === "Enter" && at >= 0) {
            event.preventDefault();
            pick(shown[at]);
          }
        }}
        maxLength={80}
        required={required}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={visible}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={visible && at >= 0 ? `${list}-${at}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-label={label}
      />
      {visible ? (
        <ul id={list} role="listbox" aria-label={t("Places")} className="absolute inset-x-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-2xl border border-rule bg-raised shadow-lg">
          {shown.map((place, index) => (
            <li key={`${place.why}-${place.label}`} id={`${list}-${index}`} role="option" aria-selected={index === at}>
              <button type="button" className={`flex w-full items-baseline justify-between gap-3 px-4 py-3 text-left ${index === at ? "bg-surface" : "hover:bg-surface"}`} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(place)} data-place-option={place.why}>
                <span className="min-w-0 truncate font-medium">{place.label}</span>
                <span className="dateline shrink-0 text-xs text-ink-soft">{detail(place)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
