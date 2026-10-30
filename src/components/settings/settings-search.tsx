"use client";

// Settings' search and its list of sections (the owner's spec, 29 October 2026: "Organize settings into clear sections
// with a search bar"). Typing shows only the sections with those words in them; nothing is sent anywhere.
import { useState } from "react";

export function SettingsSearch({ parts }: { parts: { id: string; title: string }[] }) {
  const [query, setQuery] = useState("");
  const [none, setNone] = useState(false);

  function search(value: string) {
    setQuery(value);
    const words = value.trim().toLowerCase();
    let shown = 0;
    for (const part of document.querySelectorAll<HTMLElement>("[data-settings-part]")) {
      const match = !words || (part.textContent ?? "").toLowerCase().includes(words);
      part.hidden = !match;
      if (match) shown += 1;
    }
    setNone(Boolean(words) && shown === 0);
  }

  return (
    <div className="mt-4" data-settings-search>
      <label htmlFor="settings-search" className="sr-only">Search settings</label>
      <input id="settings-search" type="search" value={query} onChange={(event) => search(event.target.value)} placeholder="Search settings" autoComplete="off" className="field" />
      {none ? <p className="mt-2 text-ink-soft">No setting has those words.</p> : null}
      {query ? null : (
        <nav aria-label="Sections" className="mt-3 flex flex-wrap gap-2">
          {parts.map((part) => (
            <a key={part.id} href={`#${part.id}`} className="rounded-full border border-rule bg-raised px-3 py-1 text-sm hover:border-rule-strong">{part.title}</a>
          ))}
        </nav>
      )}
    </div>
  );
}
