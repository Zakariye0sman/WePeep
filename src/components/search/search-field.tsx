"use client";

// Search's box, with suggestions while typing (lib/search/suggest.ts; the owner, 5 November 2026, as every platform has
// it): people, places and a tag, from two letters on, a moment after the typing stops. Up and down choose one, Enter or a
// tap opens it; Enter with none chosen searches, as the box always did. Escape closes the list. Without JavaScript it is
// the plain box it was.
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { Avatar } from "@/components/people/avatar";
import type { Suggestions } from "@/lib/search/suggest";
import { useT } from "@/components/shell/language";

/** The magnifying glass at the start of a search box (.field-search, globals.css): inside a box that is `relative`. */
export function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 h-[1.15rem] w-[1.15rem] -translate-y-1/2 text-ink-soft" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

type Choice = { key: string; href: string; label: string; detail: string; person?: Suggestions["people"][number] };

function choicesOf(found: Suggestions): Choice[] {
  return [
    ...(found.tag ? [{ key: `tag-${found.tag}`, href: `/tag/${encodeURIComponent(found.tag)}`, label: `#${found.tag}`, detail: "Tag" }] : []),
    ...found.people.map((person) => ({ key: `u-${person.username}`, href: `/u/${person.username}`, label: person.displayName || `@${person.username}`, detail: `@${person.username}`, person })),
    ...found.places.map((place) => ({ key: `p-${place.slug}`, href: `/discover/${place.slug}`, label: place.name, detail: "Place" })),
  ];
}

/** `placeholder`: what the box says while empty, when it is not the whole of WePeep being searched. */
export function SearchField({ defaultValue, autoFocus, maxLength, placeholder }: { defaultValue: string; autoFocus: boolean; maxLength: number; placeholder?: string }) {
  const router = useRouter();
  const t = useT();
  const list = useId();
  const [typed, setTyped] = useState(defaultValue);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [at, setAt] = useState(-1);
  const [open, setOpen] = useState(false);
  const asked = useRef("");

  useEffect(() => {
    const said = typed.trim();
    if (said.length < 2 || said === defaultValue.trim()) return;
    const timer = setTimeout(() => {
      asked.current = said;
      void fetch(`/api/search/suggest?q=${encodeURIComponent(said)}`, { cache: "no-store" })
        .then((answer) => (answer.ok ? (answer.json() as Promise<Suggestions>) : null))
        .then((found) => {
          if (!found || asked.current !== said) return;   // (an answer to something typed before: the newer one counts)
          setChoices(choicesOf(found));
          setAt(-1);
          setOpen(true);
        })
        .catch(() => undefined);
    }, 200);
    return () => clearTimeout(timer);
  }, [typed, defaultValue]);

  const shown = open && typed.trim().length >= 2 && choices.length > 0;
  return (
    <div className="relative grow">
      <SearchIcon />
      <input
        id="q"
        name="q"
        type="search"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (!shown) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setAt((now) => Math.min(choices.length - 1, now + 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setAt((now) => Math.max(-1, now - 1));
          } else if (event.key === "Escape") {
            setOpen(false);
          } else if (event.key === "Enter" && at >= 0) {
            event.preventDefault();
            router.push(choices[at].href);
          }
        }}
        maxLength={maxLength}
        autoFocus={autoFocus}
        autoComplete="off"
        placeholder={placeholder ?? t("People, posts, places, #tags")}
        className="field field-search"
        role="combobox"
        aria-expanded={shown}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={shown && at >= 0 ? `${list}-${at}` : undefined}
      />
      {shown ? (
        <ul id={list} role="listbox" aria-label="Suggestions" className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-2xl border border-rule bg-raised shadow-lg" data-suggestions>
          {choices.map((choice, index) => (
            <li key={choice.key} id={`${list}-${index}`} role="option" aria-selected={index === at}>
              <a
                href={choice.href}
                className={`flex items-center gap-3 px-3 py-2 ${index === at ? "bg-surface" : "hover:bg-surface"}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => {
                  event.preventDefault();
                  router.push(choice.href);
                }}
              >
                {choice.person ? <Avatar person={choice.person} size={28} /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface text-sm font-bold text-ink-soft" aria-hidden="true">{choice.detail === "Tag" ? "#" : "⌖"}</span>}
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{choice.label}</span>
                  <span className="block truncate text-sm text-ink-soft">{choice.detail}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
