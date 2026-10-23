"use client";

// Suggestions while writing a mention (the owner, 15 October 2026: "@mention suggestions while typing"): after an "@"
// and a letter or more, the people whose username begins so are listed by the box (lib/search/index.ts says who may be: the
// people the writer follows first, only people who may be found by a search, never anyone blocked either way). A tap,
// or the arrow keys and Enter or Tab, puts "@username " where the beginning was typed; Escape puts the list away.
//
// The box keeps its own value: `useMentions` gives it its handlers (`field`) and the list to draw beside it (`list`),
// in an element that is `relative`. `above`: for a box at the foot of the screen, where the list opens upwards.
import { useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent, type SyntheticEvent } from "react";

import { Avatar } from "@/components/people/avatar";
import type { MentionSuggestion } from "@/lib/search";

/** An "@" and what follows it, up to the caret, where a mention can begin (as lib/notifications/index.ts reads mentions). */
const TYPING = /(^|[^A-Za-z0-9_@./-])@([A-Za-z0-9_]{1,30})$/;

function typedAt(element: HTMLTextAreaElement): string | null {
  if (element.selectionStart !== element.selectionEnd) return null;
  return TYPING.exec(element.value.slice(0, element.selectionStart ?? 0))?.[2] ?? null;
}

export function useMentions(value: string, setValue: (next: string) => void, { above = false }: { above?: boolean } = {}) {
  const listId = useId();
  const field = useRef<HTMLTextAreaElement | null>(null);
  const asking = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [typed, setTyped] = useState<{ start: number; end: number; text: string } | null>(null);
  const [found, setFound] = useState<MentionSuggestion[]>([]);
  const [chosen, setChosen] = useState(0);

  useEffect(() => () => clearTimeout(asking.current), []);

  function away() {
    clearTimeout(asking.current);
    setTyped(null);
    setFound([]);
  }

  /** What is being typed after an "@", if anything, and the people it could be (asked a moment after the last key). */
  function look(element: HTMLTextAreaElement) {
    field.current = element;
    const text = typedAt(element);
    if (!text) return away();
    const caret = element.selectionStart ?? 0;
    setTyped({ start: caret - text.length - 1, end: caret, text });
    clearTimeout(asking.current);
    asking.current = setTimeout(async () => {
      try {
        const answer = await fetch(`/api/people/suggest?q=${encodeURIComponent(text)}`, { cache: "no-store" });
        if (!answer.ok) return;
        const people = ((await answer.json()) as { people: MentionSuggestion[] }).people;
        // (shown only if it is still what is being typed)
        if (field.current && typedAt(field.current) === text) {
          setFound(people);
          setChosen(0);
        }
      } catch {
        /* no connection just now: no list */
      }
    }, 150);
  }

  function pick(person: MentionSuggestion) {
    const element = field.current;
    if (!typed || !element) return;
    const put = `@${person.username} `;
    setValue(value.slice(0, typed.start) + put + value.slice(typed.end));
    away();
    const caret = typed.start + put.length;
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(caret, caret);
    });
  }

  const open = Boolean(typed && found.length);
  return {
    field: {
      onChange: (event: ChangeEvent<HTMLTextAreaElement>) => {
        setValue(event.target.value);
        look(event.target);
      },
      onSelect: (event: SyntheticEvent<HTMLTextAreaElement>) => look(event.currentTarget),
      onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (!open) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setChosen((now) => (now + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
        } else if (event.key === "Enter" || event.key === "Tab") {
          event.preventDefault();
          pick(found[chosen]);
        } else if (event.key === "Escape") {
          event.preventDefault();
          away();
        }
      },
      onBlur: away,
      "aria-autocomplete": "list" as const,
      "aria-controls": open ? listId : undefined,
      "aria-activedescendant": open ? `${listId}-${chosen}` : undefined,
    },
    list: open ? (
      <ul id={listId} role="listbox" aria-label="People to mention" className={`absolute inset-x-0 z-20 max-h-64 overflow-y-auto rounded-lg border border-rule bg-raised py-1 text-ink shadow-lg ${above ? "bottom-full mb-1" : "top-full mt-1"}`}>
        {found.map((person, index) => (
          <li
            key={person.username}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === chosen}
            className={`flex cursor-pointer items-center gap-2 px-3 py-2 ${index === chosen ? "bg-surface" : "hover:bg-surface"}`}
            // (pressed, the box keeps the keyboard and the caret: the person is put in where it is)
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(person)}
          >
            <Avatar person={person} size={28} />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{person.displayName || `@${person.username}`}</span>
              {person.displayName ? <span className="block truncate text-sm text-ink-soft">@{person.username}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    ) : null,
  };
}
