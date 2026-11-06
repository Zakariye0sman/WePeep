// Search: people, posts and places. Only what is public is searched. Before anything is searched it is the place to
// look around (the owner's list, 15 October 2026: "A trending or explore page", "Recent searches", "search filters"):
// the latest searches made on this device, what is being reported now (lib/search/discovery.ts: by how many people report it,
// never by likes), and people to follow. A search can be narrowed to posts, people or places, and posts to the past
// day, week or month. "#tag" goes to the tag's page. Words searched for can be saved, to be told of new posts they find
// (lib/search/saved.ts).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { FindFriends } from "@/components/people/find-friends";
import { SearchField } from "@/components/search/search-field";
import { PeopleToFollow } from "@/components/search/people-to-follow";
import { PostList } from "@/components/posts/post-card";
import { RecentSearches, RememberSearch } from "@/components/search/recent-searches";
import { peopleToFollow, trendingNow } from "@/lib/search/discovery";
import { plural, timeAgo } from "@/lib/site/format";
import { savedAmong } from "@/lib/posts/saves";
import { search, SEARCH_KINDS, SEARCH_MAX, SEARCH_WHEN, type SearchKind, type SearchWhen } from "@/lib/search";
import { getViewer } from "@/lib/accounts/session";
import { tagHref } from "@/lib/posts/tags";
import { saveSearchAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { savedSearchFor } from "@/lib/search/saved";
import { serverT } from "@/lib/site/i18n-server";

export const metadata: Metadata = { title: "Search" };
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<SearchKind, string> = { all: "All", posts: "Posts", people: "People", places: "Places", events: "Events" };
const WHEN_LABEL: Record<SearchWhen, string> = { any: "Any time", day: "Past day", week: "Past week", month: "Past month" };
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const query = await searchParams;
  const asked = one(query.q);
  // ("#flood" alone: the posts with that tag)
  const tag = /^#([\p{L}\p{N}_]{2,40})$/u.exec(asked.trim());
  if (tag && !/^\d+$/.test(tag[1])) redirect(tagHref(tag[1]));
  const kind: SearchKind = (SEARCH_KINDS as readonly string[]).includes(one(query.kind)) ? (one(query.kind) as SearchKind) : "all";
  const when: SearchWhen = one(query.when) in SEARCH_WHEN ? (one(query.when) as SearchWhen) : "any";
  const viewer = await getViewer();
  const t = await serverT();
  const results = await search(asked, { kind, when });
  const saved = await savedAmong(viewer?.id, results.posts.map((post) => post.id));
  // (whether these words are a search they saved, and their place, to keep one to it)
  const [kept, home] = viewer && results.query && !results.query.startsWith("@")
    ? await Promise.all([savedSearchFor(viewer.id, results.query), db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { name: true } } } })])
    : [null, null];
  const now = new Date();
  const nothing = results.query && !results.people.length && !results.posts.length && !results.places.length && !results.events.length;
  const narrowed = (to: { kind?: SearchKind; when?: SearchWhen }) => {
    const next = { kind, when, ...to };
    return `/search?${new URLSearchParams({ q: results.query, ...(next.kind !== "all" ? { kind: next.kind } : {}), ...(next.when !== "any" && (next.kind === "all" || next.kind === "posts") ? { when: next.when } : {}) })}`;
  };

  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">{t("Search")}</h1>
      <form role="search" action="/search" className="mt-4 flex gap-2">
        <label htmlFor="q" className="sr-only">{t("Search WePeop")}</label>
        <SearchField defaultValue={results.query} maxLength={SEARCH_MAX} autoFocus={!results.query} />
        {kind !== "all" ? <input type="hidden" name="kind" value={kind} /> : null}
        {when !== "any" ? <input type="hidden" name="when" value={when} /> : null}
        <button type="submit" className="button button-primary">{t("Search")}</button>
      </form>

      {results.query ? (
        <>
          {/* (remembered on this device as the latest search: components/search/recent-searches.tsx) */}
          <RememberSearch query={results.query} />
          <nav aria-label="Look among" className="mt-4 flex flex-wrap gap-2">
            {SEARCH_KINDS.map((option) => (
              <Link key={option} href={narrowed({ kind: option })} className="button button-small" aria-current={option === kind ? "page" : undefined}>{KIND_LABEL[option]}</Link>
            ))}
          </nav>
          {kind === "all" || kind === "posts" ? (
            <nav aria-label="Posts from" className="mt-2 flex flex-wrap gap-2">
              {(Object.keys(SEARCH_WHEN) as SearchWhen[]).map((option) => (
                <Link key={option} href={narrowed({ when: option })} className="button button-small button-quiet" aria-current={option === when ? "page" : undefined}>{WHEN_LABEL[option]}</Link>
              ))}
            </nav>
          ) : null}
          {viewer && !results.query.startsWith("@") ? (
            kept ? (
              <p className="mt-3 text-sm text-ink-soft" data-search-saved>
                You are told about new posts for this. <Link href="/settings#saved-searches" className="link">Saved searches</Link>
              </p>
            ) : (
              <ActionForm action={saveSearchAction} submitLabel="Tell me about new posts for this" submitClassName="button button-small" className="mt-3 flex flex-wrap items-center gap-x-3" resetOnSuccess={false}>
                <input type="hidden" name="q" value={results.query} />
                {home?.homeLocation ? (
                  <label className="mt-3 flex items-center gap-2 text-sm">
                    <input type="checkbox" name="home" className="h-4 w-4 accent-[color:var(--brand)]" /> Only from {home.homeLocation.name}
                  </label>
                ) : null}
              </ActionForm>
            )
          ) : null}
        </>
      ) : null}

      {nothing ? <p className="card mt-6 p-6 text-ink-soft">Nothing matches “{results.query}”.</p> : null}

      {!results.query ? <Explore viewerId={viewer?.id ?? null} /> : null}

      {results.people.length ? (
        <section aria-labelledby="people" className="mt-8">
          <h2 id="people" className="kicker border-b-2 border-ink pb-2">People</h2>
          <ul className="divide-y divide-rule">
            {results.people.map((person) => (
              <li key={person.id}>
                <Link href={`/u/${person.username}`} className="block py-3 hover:bg-surface">
                  <span className="font-semibold">{person.displayName || `@${person.username}`}</span> <span className="text-ink-soft">@{person.username}</span>
                  {person.bio ? <span className="block truncate text-sm text-ink-soft">{person.bio}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {results.places.length ? (
        <section aria-labelledby="places-found" className="mt-8">
          <h2 id="places-found" className="kicker border-b-2 border-ink pb-2">Places</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {results.places.map((place) => (
              <li key={`place-${place.slug}`}><Link href={`/discover/${place.slug}`} className="button button-small">{place.name} · {plural(place.posts, "post")}</Link></li>
            ))}
          </ul>
        </section>
      ) : null}

      {results.events.length ? (
        <section className="mt-6" aria-labelledby="events-found" data-events-found>
          <h2 id="events-found" className="kicker border-b-2 border-ink pb-2">Events</h2>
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
          <h2 id="posts" className="kicker border-b-2 border-ink pb-2">Posts</h2>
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
  return (
    <>
      <RecentSearches />
      {trending.tags.length || trending.places.length ? (
        <section aria-labelledby="trending" className="mt-8">
          <h2 id="trending" className="kicker border-b-2 border-ink pb-2">Being reported now</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {trending.tags.map((one) => (
              <li key={`tag-${one.tag}`}><Link href={tagHref(one.tag)} className="button button-small">#{one.tag} · {plural(one.people, "person", "people")}</Link></li>
            ))}
            {trending.places.map((place) => (
              <li key={`place-${place.slug}`}><Link href={`/discover/${place.slug}`} className="button button-small">{place.name} · {plural(place.people, "person", "people")}</Link></li>
            ))}
          </ul>
        </section>
      ) : null}
      <PeopleToFollow people={people} returnTo="/search" />
      {viewerId ? (
        <section id="people-you-know" aria-labelledby="know-title" className="mt-8 scroll-mt-20">
          <h2 id="know-title" className="kicker border-b-2 border-ink pb-2">People you know</h2>
          <div className="mt-3"><FindFriends /></div>
          <p className="hint mt-2">Whether people who have your email address can find you is in <Link href="/settings#settings-privacy" className="link">Settings, Privacy</Link>.</p>
        </section>
      ) : null}
    </>
  );
}
