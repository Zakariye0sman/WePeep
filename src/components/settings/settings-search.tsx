"use client";

// Settings' search (the owner's spec, 29 October 2026: "Organize settings into clear sections with a search bar").
// Each section is a line that opens where it is, so the list of them is the page itself. Typing leaves only the
// sections with those words in them, open; nothing is sent anywhere. An address that names a section opens it (a
// notification leads to Account, You to Safety).
import { useT } from "@/components/shell/language";
import { useEffect, useState } from "react";

const sections = () => document.querySelectorAll<HTMLDetailsElement>("[data-settings-part]");

export function SettingsSearch() {
  const t = useT();
  const [query, setQuery] = useState("");
  const [none, setNone] = useState(false);

  useEffect(() => {
    function openNamed() {
      const named = window.location.hash.slice(1);
      const heading = named ? document.getElementById(named) : null;
      const section = heading?.closest<HTMLDetailsElement>("[data-settings-part]");
      if (!section) return;
      section.open = true;
      heading?.scrollIntoView();
    }
    openNamed();
    window.addEventListener("hashchange", openNamed);
    return () => window.removeEventListener("hashchange", openNamed);
  }, []);

  function search(value: string) {
    setQuery(value);
    const words = value.trim().toLowerCase();
    let shown = 0;
    for (const part of sections()) {
      const match = !words || (part.textContent ?? "").toLowerCase().includes(words);
      part.hidden = !match;
      part.open = Boolean(words) && match;
      if (match) shown += 1;
    }
    setNone(Boolean(words) && shown === 0);
  }

  return (
    <div className="mb-2 mt-1 app:mt-0" data-settings-search>
      <label htmlFor="settings-search" className="sr-only">{t("Search settings")}</label>
      <input id="settings-search" type="search" value={query} onChange={(event) => search(event.target.value)} placeholder={t("Search settings")} autoComplete="off" className="field rounded-full border-transparent bg-surface px-4" />
      {none ? <p className="mt-2 text-ink-soft">{t("No setting has those words.")}</p> : null}
    </div>
  );
}
