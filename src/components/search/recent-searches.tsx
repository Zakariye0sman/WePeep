"use client";

// What this person searched for lately (the owner's list, 15 October 2026: "Recent searches"), kept on this device only
// (never sent anywhere), eight at most, the latest first: under the search box before anything is searched, each a tap
// from being searched again, and "Clear" to forget them. A search made is remembered as its page is shown.
import Link from "next/link";
import { useEffect, useState } from "react";

import { SEARCHES_KEY } from "@/lib/site";
import { useT } from "@/components/shell/language";

const KEPT = 8;

function read(): string[] {
  try {
    const kept = JSON.parse(localStorage.getItem(SEARCHES_KEY) ?? "[]") as unknown;
    return Array.isArray(kept) ? kept.filter((one): one is string => typeof one === "string").slice(0, KEPT) : [];
  } catch {
    return [];
  }
}

function write(list: string[]): void {
  try {
    if (list.length) localStorage.setItem(SEARCHES_KEY, JSON.stringify(list.slice(0, KEPT)));
    else localStorage.removeItem(SEARCHES_KEY);
  } catch {
    /* private mode: not remembered */
  }
}

/** Remembers a search as its page is shown. */
export function RememberSearch({ query }: { query: string }) {
  useEffect(() => {
    const asked = query.trim();
    if (!asked) return;
    write([asked, ...read().filter((one) => one.toLowerCase() !== asked.toLowerCase())]);
  }, [query]);
  return null;
}

export function RecentSearches() {
  const t = useT();
  const [list, setList] = useState<string[] | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what is kept lives outside React (in the browser's storage): read once after mounting
    setList(read());
  }, []);
  if (!list?.length) return null;
  return (
    <section aria-labelledby="recent-searches" className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="recent-searches" className="section-title">{t("Recent")}</h2>
        <button
          type="button"
          className="text-sm font-semibold text-ink-soft hover:text-ink"
          onClick={() => {
            write([]);
            setList([]);
          }}
        >
          {t("Clear")}
        </button>
      </div>
      <ul className="mt-3 flex flex-wrap gap-2">
        {list.map((one) => (
          <li key={one}>
            <Link href={`/search?q=${encodeURIComponent(one)}`} className="button button-small">{one}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
