// Search: people, posts and places. Only what is public is searched. Before anything is searched it is the place to
// look around (the owner's list, 15 October 2026: "A trending or explore page", "Recent searches", "search filters"):
// the latest searches made on this device, what is being reported now (lib/search/discovery.ts: by how many people report it,
// never by likes), and people to follow. A search can be narrowed to posts, people or places, and posts to the past
// day, week or month. "#tag" goes to the tag's page. Words searched for can be saved, to be told of new posts they find
// (lib/search/saved.ts).
import { CrisisHelp } from "@/components/safety/crisis-help";
import { mayNeedHelp } from "@/lib/safety/crisis";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { FindFriends } from "@/components/people/find-friends";
import { ShareButton } from "@/components/posts/share-button";
import { Avatar } from "@/components/people/avatar";
import { VerifiedMark } from "@/components/people/verified-mark";
import { checkMarkOf } from "@/lib/accounts/about";
import { SearchField } from "@/components/search/search-field";
import { PeopleToFollow } from "@/components/search/people-to-follow";
import { PostList } from "@/components/posts/post-card";
import { RecentSearches, RememberSearch } from "@/components/search/recent-searches";
import { peopleToFollow, trendingNow } from "@/lib/search/discovery";
import { timeAgo } from "@/lib/site/format";
import { savedAmong } from "@/lib/posts/saves";
import { search, SEARCH_KINDS, SEARCH_MAX, SEARCH_WHEN, type SearchKind, type SearchWhen } from "@/lib/search";
import { getViewer } from "@/lib/accounts/session";
import { tagHref } from "@/lib/posts/tags";
import { saveSearchAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { savedSearchFor } from "@/lib/search/saved";
import { serverT } from "@/lib/site/i18n-server";

export const metadata: Metadata = { title: "Search" };
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<SearchKind, string> = { all: "All", posts: "Posts", people: "People", places: "Places", events: "Events" };
const WHEN_LABEL: Record<SearchWhen, string> = { any: "Any time", day: "Past day", week: "Past week", month: "Past month" };
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const query = await searchParams;
  // (one person's posts: "from:@ana" among the words, as X has it, or ?from= from the search on a profile)
  const named = /(?:^|\s)from:@?([a-z0-9_.]{1,40})(?=\s|$)/i.exec(one(query.q));
  const from = (named?.[1] ?? one(query.from).replace(/^@/, "")).toLowerCase();
  const fromName = /^[a-z0-9_.]{1,40}$/.test(from) ? from : null;
  const asked = named ? one(query.q).replace(named[0], " ").trim() : one(query.q);
  // ("#flood" alone: the posts with that tag)
  const tag = /^#([\p{L}\p{N}_]{2,40})$/u.exec(asked.trim());
  if (tag && !/^\d+$/.test(tag[1])) redirect(tagHref(tag[1]));
  const kind: SearchKind = (SEARCH_KINDS as readonly string[]).includes(one(query.kind)) ? (one(query.kind) as SearchKind) : "all";
  const when: SearchWhen = one(query.when) in SEARCH_WHEN ? (one(query.when) as SearchWhen) : "any";
  const viewer = await getViewer();
  const t = await serverT();
  const results = await search(asked, { kind, when, from: fromName });
  const saved = await savedAmong(viewer?.id, results.posts.map((post) => post.id));
  // (whether these words are a search they saved)
  const kept = viewer && results.query && !results.query.startsWith("@") && !fromName ? await savedSearchFor(viewer.id, results.query) : null;
  const now = new Date();
  const nothing = results.query && !results.people.length && !results.posts.length && !results.places.length && !results.events.length;
  const narrowed = (to: { kind?: SearchKind; when?: SearchWhen }) => {
    const next = { kind, when, ...to };
    return `/search?${new URLSearchParams({ q: results.query, ...(fromName ? { from: fromName } : {}), ...(next.kind !== "all" ? { kind: next.kind } : {}), ...(next.when !== "any" && (next.kind === "all" || next.kind === "posts") ? { when: next.when } : {}) })}`;
  };

  return (
    <div className="max-w-3xl">
      {/* (in the app the bar says "Search" above it, and the box is the top of the screen, as in the apps people know) */}
      <h1 className="headline text-3xl app:sr-only">{t("Search")}</h1>
      <form role="search" action="/search" className="mt-4 flex gap-2 app:mt-1">
        <label htmlFor="q" className="sr-only">{t("Search WePeep")}</label>
        <SearchField defaultValue={results.query} maxLength={SEARCH_MAX} autoFocus={!results.query} placeholder={fromName ? t("Search @{name}'s posts", { name: fromName }) : undefined} />
        {fromName ? <input type="hidden" name="from" value={fromName} /> : null}
        {kind !== "all" ? <input type="hidden" name="kind" value={kind} /> : null}
        {when !== "any" ? <input type="hidden" name="when" value={when} /> : null}
        {/* (Enter, or the keyboard's own Search key, searches: no button beside the box) */}
        <button type="submit" className="sr-only">{t("Search")}</button>
      </form>
      {/* (words that may be about thinking of suicide or of hurting oneself: the help line, plainly; lib/safety/crisis.ts) */}
      {results.query && mayNeedHelp(results.query) ? <div className="mt-4"><CrisisHelp t={t} /></div> : null}

      {/* (looking among one fromName's posts: said, with the way back to all of WePeep) */}
      {fromName ? (
        <p className="mt-3" data-search-from>
          <Link href={results.query ? `/search?${new URLSearchParams({ q: results.query })}` : "/search"} className="button button-small" aria-label={t("Search all of WePeep, not only @{name}'s posts", { name: fromName })}>
            {t("From @{name}", { name: fromName })}
            <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </Link>
        </p>
      ) : null}
      {fromName && !results.query ? <p className="hint mt-4">{t("Type the words to look for among @{name}'s posts.", { name: fromName })}</p> : null}
      {results.query ? (
        <>
          {/* (remembered on this device as the latest search: components/search/recent-searches.tsx) */}
          <RememberSearch query={results.query} />
          {/* (what to look among, as tabs over what was found, as Instagram and TikTok have them; how recent, a row of chips) */}
          <nav aria-label="Look among" className={`-mx-4 mt-3 flex overflow-x-auto border-b border-rule px-4 [scrollbar-width:none] ${fromName ? "hidden" : ""}`}>
            {SEARCH_KINDS.map((option) => (
              <Link key={option} href={narrowed({ kind: option })} className="tab" aria-current={option === kind ? "page" : undefined}>{t(KIND_LABEL[option])}</Link>
            ))}
          </nav>
          {kind === "all" || kind === "posts" ? (
            <nav aria-label="Posts from" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&>*]:shrink-0 [&>*]:whitespace-nowrap">
              {(Object.keys(SEARCH_WHEN) as SearchWhen[]).map((option) => (
                <Link key={option} href={narrowed({ when: option })} className="button button-small" aria-current={option === when ? "page" : undefined}>{t(WHEN_LABEL[option])}</Link>
              ))}
            </nav>
          ) : null}
          {viewer && !results.query.startsWith("@") && !fromName ? (
            kept ? (
              <p className="mt-3 text-sm text-ink-soft" data-search-saved>
                {t("You are told about new posts for this.")} <Link href="/settings#saved-searches" className="link">{t("Saved searches")}</Link>
              </p>
            ) : (
              <ActionForm action={saveSearchAction} submitLabel={t("Tell me about new posts for this")} submitClassName="button button-small" className="mt-3" resetOnSuccess={false}>
                <input type="hidden" name="q" value={results.query} />
              </ActionForm>
            )
          ) : null}
        </>
      ) : null}

      {nothing ? <p className="card mt-6 p-6 text-ink-soft">{t("Nothing matches “{query}”.", { query: results.query })}</p> : null}

      {!results.query && !fromName ? <Explore viewerId={viewer?.id ?? null} /> : null}

      {results.people.length ? (
        <section aria-labelledby="people" className="mt-8">
          <h2 id="people" className="section-title">{t("People")}</h2>
          {/* (each with their picture and WePeep's mark, as every app lists people) */}
          <ul className="mt-1">
            {results.people.map((person) => (
              <li key={person.id}>
                <Link href={`/u/${person.username}`} className="-mx-4 flex items-center gap-3 px-4 py-3 hover:bg-surface">
                  <Avatar person={person} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">
                      {person.displayName || `@${person.username}`}
                      {checkMarkOf(person) ? <VerifiedMark as={checkMarkOf(person)!} /> : null}
                    </span>
                    <span className="block truncate text-sm text-ink-soft">@{person.username}{person.bio ? ` · ${person.bio}` : ""}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {results.places.length ? (
        <section aria-labelledby="places-found" className="mt-8">
          <h2 id="places-found" className="section-title">{t("Places")}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {results.places.map((place) => (
              <li key={`place-${place.slug}`}><Link href={`/discover/${place.slug}`} className="button button-small">{place.name} · {t(place.posts === 1 ? "{count} post" : "{count} posts", { count: place.posts })}</Link></li>
            ))}
          </ul>
        </section>
      ) : null}

      {results.events.length ? (
        <section className="mt-6" aria-labelledby="events-found" data-events-found>
          <h2 id="events-found" className="section-title">{t("Events")}</h2>
          <ul className="mt-3 space-y-2">
            {results.events.map((event) => (
              <li key={event.id}>
                <Link href={`/events/${event.id}`} className="font-semibold hover:underline">{event.title}</Link>
                <span className="block text-sm text-ink-soft">{event.place ? `${event.place} · ` : ""}last added {timeAgo(event.updatedAt, now)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {results.posts.length ? (
        <section aria-labelledby="posts" className="mt-8">
          <h2 id="posts" className="section-title">{t("Posts")}</h2>
          <div className="mt-3"><PostList posts={results.posts} now={now} saved={saved} empty="" /></div>
        </section>
      ) : null}
    </div>
  );
}

/**
 * Before anything is searched: the latest searches here, what is being reported now, people to follow, and (signed in)
 * people they know, found from their contacts (components/people/find-friends.tsx; here since 5 November 2026, when
 * "Find friends" stopped being a page of its own).
 */
async function Explore({ viewerId }: { viewerId: string | null }) {
  const [trending, people] = await Promise.all([trendingNow(), viewerId ? peopleToFollow(viewerId) : Promise.resolve([])]);
  const t = await serverT();
  return (
    <>
      <RecentSearches />
      {trending.tags.length || trending.places.length ? (
        <section aria-labelledby="trending" className="mt-8">
          <h2 id="trending" className="section-title">{t("Being reported now")}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {trending.tags.map((one) => (
              <li key={`tag-${one.tag}`}><Link href={tagHref(one.tag)} className="button button-small">#{one.tag} · {t(one.people === 1 ? "{count} person" : "{count} people", { count: one.people })}</Link></li>
            ))}
            {trending.places.map((place) => (
              <li key={`place-${place.slug}`}><Link href={`/discover/${place.slug}`} className="button button-small">{place.name} · {t(place.people === 1 ? "{count} person" : "{count} people", { count: place.people })}</Link></li>
            ))}
          </ul>
        </section>
      ) : null}
      {/* (one section of people, since 7 November 2026, the owner: "People to follow" and "People you know" were two, one
          under the other. The suggestions, then those found among one's own contacts) */}
      {people.length || viewerId ? (
        <section id="people-you-know" aria-labelledby="people-title" className="mt-8 scroll-mt-20" data-acts>
          <h2 id="people-title" className="section-title">{t("People")}</h2>
          <PeopleToFollow people={people} returnTo="/search" bare />
          {viewerId ? (
            <>
              <div className="mt-3"><FindFriends /></div>
              {/* (and for those not here yet, the app's address: the phone's share sheet, or the link to copy; the You screen's
                  "Find and invite friends" comes here) */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2" data-invite>
                <span className="text-sm">{t("Not here yet? Send them the app.")}</span>
                <ShareButton path="/app" title="WePeep" text="Join me on WePeep, where every claim carries its evidence." label="Invite friends" />
              </div>
              <p className="hint mt-2">Whether people who have your email address can find you is in <Link href="/settings#settings-privacy" className="link">Settings, Privacy</Link>.</p>
            </>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
