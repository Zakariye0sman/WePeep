"use client";

// News: current headlines for a topic, in three columns by the general lean of the outlet that published each one (the
// server's table: lib/news/lean.ts). The server fetches and keeps them (lib/news/service.ts); this page only asks for a
// topic -- or for the words typed in the search box -- and draws what comes back, narrowed by the Filters menu under
// the search box. Each headline carries its Reliability, a percentage decided by the site's AI, and opens in one of two
// windows: its TITLE opens the article (the publisher's own summary and the way to the full article at its publisher);
// its SCORE opens the reliability (the score, the AI's reasons, and who else reported the story).
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { NewsPicture } from "@/components/news/news-picture";
import { NewsScore, scoreWords } from "@/components/news/news-score";
import { REFRESH } from "@/components/pull-to-refresh";
import { ShareButton } from "@/components/share-button";
import { COLUMN_LABELS, COLUMNS, type Column } from "@/lib/news/lean";
import { topicsInOrder } from "@/lib/news/topics";
import type { AlsoReported, NewsPage, ShownArticle } from "@/lib/news/types";

const COLUMN_WORDS: Record<Column, string> = { left: "left", center: "unbiased", right: "right" };
const RESCORE_CHECK_MS = 12_000;   // while reports are still being scored, the page asks again this often...
const RESCORE_CHECKS = 25;         // ...at most this many times
const FAILED = "Couldn't load the news just now. Please try again in a little while.";

type Filters = { min: number; rests: "any" | "corroborated" | "widely"; hours: number; sides: Record<Column, boolean> };
const NO_FILTERS: Filters = { min: 0, rests: "any", hours: 0, sides: { left: true, center: true, right: true } };
type Mode = "article" | "score";

function ago(iso: string, now: number): string {
  const then = Date.parse(iso || "");
  if (Number.isNaN(then)) return "";
  const minutes = Math.max(0, Math.round((now - then) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** A web address from a publisher goes into a link only if it is one (the server only sends web addresses, too). */
const outward = (url: string) => (/^https?:\/\//i.test(url || "") ? url : null);

/** An article's outlet, its lean and its time. In a column, a lean that is the column's own word is not said again
 *  ("Unbiased" under "Unbiased"); one finer than it still is ("Leans left" under "Left"). */
function Meta({ article, now, column }: { article: Pick<ShownArticle, "source" | "leanLabel" | "publishedAt"> | AlsoReported; now: number; column?: Column }) {
  const when = ago(article.publishedAt, now);
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 font-mono text-xs text-ink-soft">
      <span className="font-bold text-ink">{article.source}</span>
      {article.leanLabel && !(column && article.leanLabel === COLUMN_LABELS[column]) ? <span>{article.leanLabel}</span> : null}
      {when ? <time dateTime={article.publishedAt}>{when}</time> : null}
    </p>
  );
}

function Card({ article, now, open, column }: { article: ShownArticle; now: number; open: (article: ShownArticle, mode: Mode) => void; column?: Column }) {
  return (
    <article className="border-b border-rule py-4">
      {article.picture ? (
        <button type="button" className="block w-full" tabIndex={-1} aria-hidden="true" onClick={() => open(article, "article")}>
          <NewsPicture id={article.id} frame="mb-3" className="aspect-[16/9] w-full rounded-lg border border-rule" />
        </button>
      ) : null}
      <h3 className="headline text-lg">
        <button type="button" className="text-left hover:underline" onClick={() => open(article, "article")}>
          {article.title}
        </button>
      </h3>
      {article.description ? <p className="mt-1 text-sm text-ink-soft">{article.description}</p> : null}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <Meta article={article} now={now} column={column} />
        <button type="button" className="rounded-full" onClick={() => open(article, "score")} aria-label={`${scoreWords(article.reliability)}. Why?`}>
          <NewsScore reliability={article.reliability} />
        </button>
      </div>
    </article>
  );
}

/** `chosen`: the news topics the reader chose (while setting up, or in Settings), shown first after the front page. */
export function NewsView({ initial, chosen = [], renderedAt, read, show }: { initial: NewsPage; chosen?: readonly string[]; renderedAt: number; read: string | null; show: Mode }) {
  const [data, setData] = useState(initial);
  const [topic, setTopic] = useState(initial.topic);
  const [words, setWords] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [side, setSide] = useState<Column>("center");   // on a phone, one column at a time
  const [opened, setOpened] = useState<{ id: string; mode: Mode } | null>(read ? { id: read, mode: show } : null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(0);   // screenfuls of older headlines asked for, beyond the first
  const [fetchingOlder, setFetchingOlder] = useState(false);
  const [now, setNow] = useState(renderedAt);
  const ticket = useRef(0);
  const rechecks = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const filterBox = useRef<HTMLDivElement>(null);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);

  const everything = useMemo(() => [...COLUMNS.flatMap((column) => data.columns[column]), ...data.unrated], [data]);
  const reading = opened ? everything.find((article) => article.id === opened.id) ?? null : null;

  // ---------------------------------------------------------------- loading a topic, or a search
  // `quietly`: the same page asked for again, to pick up scores that have arrived or to go further back -- nothing
  // dims. `forMore`: how many screenfuls of older headlines, beyond the first. Says whether the page was drawn.
  const load = useCallback(async (forTopic: string, forWords: string, quietly = false, forMore = 0): Promise<boolean> => {
    const mine = (ticket.current += 1);
    if (!quietly) rechecks.current = 0;
    try {
      const query = new URLSearchParams();
      if (forTopic) query.set("topic", forTopic);
      if (forWords.trim()) query.set("q", forWords.trim());
      if (forMore) query.set("more", String(forMore));
      const response = await fetch(`/api/news?${query}`, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const page = (await response.json()) as NewsPage;
      if (mine !== ticket.current) return false;   // a slow answer for a topic (or words) already left is not drawn
      setData(page);
      setNow(Date.now());
      setFailed(false);
      // (a headline asked for in the address that is no longer held: the page is shown without a window)
      const held = new Set([...COLUMNS.flatMap((column) => page.columns[column]), ...page.unrated].map((article) => article.id));
      if (!quietly) setOpened((current) => (current && !held.has(current.id) ? null : current));
      return true;
    } catch {
      if (mine === ticket.current && !quietly) setFailed(true);
      return false;
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, []);

  // The first load: the server drew the page from what was kept; this fetches whatever is due. A headline pressed on
  // Home arrives as ?read=<its id>; the address goes back to the plain one, so a refresh does not open it again.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("read")) {
      window.history.replaceState(null, "", `/news${initial.topic !== "top" ? `?topic=${initial.topic}` : ""}`);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- asking the server: state is set when its answer arrives, not during the effect
    void load(initial.topic, "");
  }, [load, initial.topic]);

  // the screen refreshed (pulled down, or the News tab tapped at the top): the headlines are asked for again
  useEffect(() => {
    const again = () => void load(topic, words, false, more);
    window.addEventListener(REFRESH, again);
    return () => window.removeEventListener(REFRESH, again);
  }, [load, topic, words, more]);

  // while reports are still being scored, ask again now and then
  useEffect(() => {
    if (!data.scoring || rechecks.current >= RESCORE_CHECKS) return;
    const timer = setTimeout(() => {
      rechecks.current += 1;
      void load(topic, words, true, more);
    }, RESCORE_CHECK_MS);
    return () => clearTimeout(timer);
  }, [data, load, topic, words, more]);

  // Older headlines: the page as it is, and a screenful more of each column under it.
  async function older() {
    if (fetchingOlder) return;
    setFetchingOlder(true);
    if (await load(topic, words, true, more + 1)) setMore(more + 1);
    setFetchingOlder(false);
  }

  function choose(next: string) {
    clearTimeout(typing.current);
    setWords("");
    setMore(0);
    setTopic(next);
    setLoading(true);
    window.history.replaceState(null, "", `/news${next !== "top" ? `?topic=${next}` : ""}`);
    void load(next, "");
  }

  // a search, a moment after the typing stops
  function search(typed: string) {
    setWords(typed);
    clearTimeout(typing.current);
    typing.current = setTimeout(() => {
      setMore(0);
      setLoading(true);
      void load(topic, typed);
    }, typed ? 300 : 0);
  }

  // ---------------------------------------------------------------- the window
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (reading && !element.open) element.showModal();
    if (!reading && element.open) element.close();
  }, [reading]);

  // ---------------------------------------------------------------- the filters
  // They narrow what the page already has (nothing is asked of the server), so the slider answers as it moves.
  const active = Number(filters.min > 0) + Number(filters.rests !== "any") + Number(filters.hours > 0) + Number(Object.values(filters.sides).some((on) => !on));
  const passes = useCallback(
    (article: ShownArticle) => {
      const reliability = article.reliability;
      // (a headline with no number -- an opinion, or one still being scored -- cannot be "at or above" anything)
      if (filters.min > 0 && (reliability.score === null || reliability.score < filters.min)) return false;
      if (filters.rests === "corroborated" && !reliability.alsoCount) return false;
      if (filters.rests === "widely" && reliability.label !== "Widely corroborated") return false;
      if (filters.hours > 0) {
        const then = Date.parse(article.publishedAt || "");
        if (Number.isNaN(then) || now - then > filters.hours * 3_600_000) return false;
      }
      return true;
    },
    [filters, now],
  );
  useEffect(() => {
    if (!filtersOpen) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !filterBox.current?.contains(event.target as Node)) setFiltersOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [filtersOpen]);

  const sides = COLUMNS.filter((column) => filters.sides[column]);
  const phoneSide = sides.includes(side) ? side : sides[0];
  const visible = Object.fromEntries(COLUMNS.map((column) => [column, data.columns[column].filter(passes)])) as Record<Column, ShownArticle[]>;
  const others = data.unrated.filter(passes);
  const total = sides.reduce((sum, column) => sum + data.columns[column].length, 0) + data.unrated.length;
  const showing = sides.reduce((sum, column) => sum + visible[column].length, 0) + others.length;
  const found = COLUMNS.reduce((sum, column) => sum + data.columns[column].length, 0) + data.unrated.length;
  const nothingYet = found === 0 && loading && !data.query;
  const notice = failed ? FAILED : nothingYet ? null : data.notice;

  return (
    <div>
      <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="max-w-2xl">
          <h1 className="headline text-5xl md:text-6xl">News Articles</h1>
        </div>
        <div className="w-full shrink-0 md:w-72">
          <div role="search">
            <label htmlFor="news-search" className="sr-only">Search the news</label>
            <input id="news-search" type="search" className="field" placeholder="Search the news" autoComplete="off" maxLength={100} value={words} onChange={(event) => search(event.target.value)} />
          </div>
          {/* Filters, under the search box: they narrow what is on the page; nothing is asked of the server. */}
          <div ref={filterBox} className="relative mt-2">
            <button type="button" className="button button-small w-full justify-between" aria-expanded={filtersOpen} aria-controls="news-filters" onClick={() => setFiltersOpen((open) => !open)}>
              <span>
                Filters{active ? <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-xs text-on-brand">{active}</span> : null}
              </span>
              <span aria-hidden="true">{filtersOpen ? "▴" : "▾"}</span>
            </button>
            {filtersOpen ? (
              <div id="news-filters" className="absolute right-0 z-20 mt-2 w-full min-w-64 space-y-4 rounded-xl border border-rule bg-raised p-4 shadow-lg">
                <div>
                  <div className="flex items-baseline justify-between">
                    <label htmlFor="news-filter-min" className="label mb-0">Reliability</label>
                    <output htmlFor="news-filter-min" className="font-mono text-xs">{filters.min > 0 ? `${filters.min}% or higher` : "Any"}</output>
                  </div>
                  <input id="news-filter-min" type="range" min={0} max={100} step={5} value={filters.min} className="mt-2 w-full accent-[var(--brand)]" aria-describedby="news-filter-min-hint" onChange={(event) => setFilters({ ...filters, min: Number(event.target.value) || 0 })} />
                  <div className="flex justify-between font-mono text-xs text-ink-soft" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
                  <p id="news-filter-min-hint" className="hint mt-1">Shows headlines scored at or above this. Opinion pieces, and headlines still being scored, have no number.</p>
                </div>
                <fieldset>
                  <legend className="label">Corroboration</legend>
                  {([["any", "Any"], ["corroborated", "Reported by another newsroom"], ["widely", "Widely corroborated"]] as const).map(([value, label]) => (
                    <label key={value} className="flex items-center gap-2 py-0.5 text-sm">
                      <input type="radio" name="news-filter-rests" checked={filters.rests === value} onChange={() => setFilters({ ...filters, rests: value })} /> {label}
                    </label>
                  ))}
                </fieldset>
                <fieldset>
                  <legend className="label">Published</legend>
                  {([[0, "Any time"], [1, "Last hour"], [6, "Last 6 hours"], [24, "Last 24 hours"]] as const).map(([value, label]) => (
                    <label key={value} className="flex items-center gap-2 py-0.5 text-sm">
                      <input type="radio" name="news-filter-hours" checked={filters.hours === value} onChange={() => setFilters({ ...filters, hours: value })} /> {label}
                    </label>
                  ))}
                </fieldset>
                <fieldset>
                  <legend className="label">Sides</legend>
                  {COLUMNS.map((column) => (
                    <label key={column} className="flex items-center gap-2 py-0.5 text-sm">
                      <input type="checkbox" checked={filters.sides[column]} onChange={(event) => setFilters({ ...filters, sides: { ...filters.sides, [column]: event.target.checked } })} /> {COLUMN_LABELS[column]}
                    </label>
                  ))}
                </fieldset>
                <button type="button" className="button button-small" onClick={() => setFilters(NO_FILTERS)}>Reset filters</button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div role="tablist" aria-label="Topic" className="-mx-4 mt-5 flex overflow-x-auto border-b border-rule px-4">
        {topicsInOrder(data.topics, chosen).map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={!data.query && item.id === topic} className="tab" aria-current={!data.query && item.id === topic ? "page" : undefined} onClick={() => choose(item.id)}>
            <span aria-hidden="true" className="mr-1.5">{item.emoji}</span>
            {item.label}
          </button>
        ))}
      </div>

      {data.query ? (
        <p role="status" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span>{found} {found === 1 ? "headline" : "headlines"} for “{data.query}”, across every topic</span>
          <button type="button" className="link" onClick={() => search("")}>Clear</button>
        </p>
      ) : null}
      {active ? (
        <p role="status" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span>Showing {showing} of {total} {total === 1 ? "headline" : "headlines"}</span>
          <button type="button" className="link" onClick={() => setFilters(NO_FILTERS)}>Reset filters</button>
        </p>
      ) : null}
      {notice ? <p role="status" className="card mt-4 p-4">{notice}</p> : null}
      {nothingYet ? <p role="status" className="card mt-4 p-4 text-ink-soft">Fetching the latest headlines…</p> : null}

      {/* On a phone: one side at a time, chosen here. On a wider screen: all three, side by side. */}
      {sides.length > 1 ? (
        <div className="mt-4 grid gap-2 md:hidden" style={{ gridTemplateColumns: `repeat(${sides.length}, minmax(0, 1fr))` }} role="group" aria-label="Which side to show">
          {sides.map((column) => (
            <button key={column} type="button" className="button button-small" aria-pressed={phoneSide === column} onClick={() => setSide(column)}>
              {COLUMN_LABELS[column]}
            </button>
          ))}
        </div>
      ) : null}

      <div className={`mt-2 grid gap-x-8 md:mt-4 md:[grid-template-columns:repeat(var(--sides),minmax(0,1fr))] ${loading ? "opacity-60" : ""}`} style={{ "--sides": Math.max(sides.length, 1) } as React.CSSProperties} aria-live="polite" aria-busy={loading}>
        {sides.map((column) => (
          <section key={column} aria-labelledby={`news-${column}`} className={phoneSide === column ? "" : "hidden md:block"}>
            <h2 id={`news-${column}`} className="kicker hidden border-b-2 border-ink pb-2 md:block">{COLUMN_LABELS[column]}</h2>
            {visible[column].map((article) => (
              <Card key={article.id} article={article} now={now} column={column} open={(chosen, mode) => setOpened({ id: chosen.id, mode })} />
            ))}
            {visible[column].length === 0 && !nothingYet ? (
              <p className="py-4 text-sm text-ink-soft">
                {active && data.columns[column].length ? "Nothing here passes your filters." : data.query ? `Nothing from outlets rated ${COLUMN_WORDS[column]} matches.` : `No headlines from outlets rated ${COLUMN_WORDS[column]} on this topic right now.`}
              </p>
            ) : null}
          </section>
        ))}
      </div>

      {others.length ? (
        <section aria-labelledby="news-unrated" className="mt-10">
          <h2 id="news-unrated" className="kicker border-b-2 border-ink pb-2">Not rated</h2>
          <p className="mt-2 text-sm text-ink-soft">From outlets Prosophic has not rated. They are listed, never guessed at.</p>
          <div className="grid gap-x-8 md:grid-cols-3">
            {others.map((article) => (
              <Card key={article.id} article={article} now={now} open={(chosen, mode) => setOpened({ id: chosen.id, mode })} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Headlines are added to as newer ones come in, not put in their place: the older ones are further down. */}
      {data.older ? (
        <p className="mt-8 text-center">
          <button type="button" className="button" onClick={() => void older()} disabled={fetchingOlder}>{fetchingOlder ? "Fetching…" : "Show older headlines"}</button>
        </p>
      ) : null}

      {data.updatedAt ? <p className="mt-8 font-mono text-xs text-ink-soft">Updated {ago(data.updatedAt, now)}</p> : null}
      <p className="mt-2 text-sm text-ink-soft">
        A newsroom&apos;s report is scored on who else is reporting it. A claim in a post here is rated on the evidence attached to it. <Link href="/how-it-works#news" className="link">How the News page works</Link>
      </p>

      {/* A headline, opened: the ARTICLE (its title was pressed) or its RELIABILITY (its score was pressed) -- never
          both at once. Each has one small button that leads to the other, for the same headline. */}
      <dialog ref={dialog} aria-labelledby="news-reader-title" onClose={() => setOpened(null)} onClick={(event) => event.target === dialog.current && dialog.current?.close()} className="m-auto w-[min(42rem,calc(100vw-2rem))] max-w-none rounded-xl border border-rule bg-raised p-0 text-ink backdrop:bg-black/50">
        {reading && opened ? (
          <article className="max-h-[85vh] overflow-y-auto p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="kicker">{opened.mode === "article" ? "Article" : "Reliability"}</p>
              <button type="button" className="button button-small button-quiet -mr-2 -mt-2" onClick={() => dialog.current?.close()} aria-label="Close" autoFocus>✕</button>
            </div>
            <div className="mt-1"><Meta article={reading} now={now} /></div>
            <h2 id="news-reader-title" className="headline mt-1 text-2xl">{reading.title}</h2>

            {opened.mode === "article" ? (
              <section aria-label="The article" className="mt-4">
                {reading.picture ? (
                  <figure className="mb-4">
                    <NewsPicture id={reading.id} className="max-h-80 w-full rounded-lg border border-rule" />
                    <figcaption className="mt-1 text-xs text-ink-soft">Picture: {reading.source || reading.domain}</figcaption>
                  </figure>
                ) : null}
                <p className={`font-serif text-lg ${reading.summary ? "" : "text-ink-soft"}`}>{reading.summary || "The publisher gave no summary of this article."}</p>
                <p className="hint mt-3">This is the publisher&apos;s own summary. The article itself is theirs to publish, so it opens on their site.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {outward(reading.url) ? (
                    <a href={outward(reading.url)!} target="_blank" rel="noopener noreferrer" className="button button-primary">Read the full article at {reading.source || reading.domain}</a>
                  ) : null}
                  <button type="button" className="button" onClick={() => setOpened({ id: reading.id, mode: "score" })}>
                    {reading.reliability.score !== null ? `Reliability ${reading.reliability.score}%: see why` : reading.reliability.pending ? "Reliability: not scored yet" : `${reading.reliability.label}: not scored. See why`}
                  </button>
                </div>
                <div className="mt-4">
                  <ShareButton
                    path={`/news?${new URLSearchParams({ topic, read: reading.id }).toString()}`}
                    title={reading.title}
                    text={reading.source || reading.domain}
                    message={outward(reading.url) ? `/messages/new?url=${encodeURIComponent(reading.url)}&title=${encodeURIComponent(reading.title)}&source=${encodeURIComponent(reading.source || reading.domain)}` : null}
                  />
                </div>
              </section>
            ) : (
              <section aria-label="Its reliability" className="mt-4">
                <p className="flex flex-wrap items-baseline gap-3">
                  {reading.reliability.score !== null ? <span className={`font-mono text-4xl font-bold ${reading.reliability.band === "strong" ? "text-brand-ink" : reading.reliability.band === "weak" ? "text-[color:var(--disputed-ink)]" : ""}`}>{reading.reliability.score}%</span> : null}
                  <span className="text-lg font-semibold">{reading.reliability.score !== null ? reading.reliability.label : reading.reliability.pending ? "Not scored yet" : `${reading.reliability.label}: not scored`}</span>
                </p>
                <ul className="mt-3 list-disc space-y-1 pl-5">
                  {reading.reliability.reasons.map((reason, index) => (
                    <li key={index}>{reason}</li>
                  ))}
                </ul>
                {reading.reliability.alsoReported.length ? (
                  <div className="mt-5">
                    <h3 className="kicker">Also reported by</h3>
                    <ul className="mt-2 space-y-3">
                      {reading.reliability.alsoReported.map((other) => (
                        <li key={other.url}>
                          <Meta article={other} now={now} />
                          {outward(other.url) ? <a href={outward(other.url)!} target="_blank" rel="noopener noreferrer" className="link">{other.title}</a> : <span>{other.title}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {reading.reliability.how ? <p className="hint mt-5">{reading.reliability.how}</p> : null}
                <p className="hint mt-2">{reading.reliability.note}</p>
                <button type="button" className="button mt-4" onClick={() => setOpened({ id: reading.id, mode: "article" })}>Read the article&apos;s summary</button>
              </section>
            )}
          </article>
        ) : null}
      </dialog>
    </div>
  );
}
