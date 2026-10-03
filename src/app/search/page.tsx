// Search: people, posts, places and topics. Only what is public is searched.
import type { Metadata } from "next";
import Link from "next/link";

import { PostList } from "@/components/post-card";
import { plural } from "@/lib/format";
import { search, SEARCH_MAX } from "@/lib/search";

export const metadata: Metadata = { title: "Search" };
export const dynamic = "force-dynamic";

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const query = await searchParams;
  const asked = (Array.isArray(query.q) ? query.q[0] : query.q) ?? "";
  const results = await search(asked);
  const now = new Date();
  const nothing = results.query && !results.people.length && !results.posts.length && !results.places.length && !results.topics.length;

  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">Search</h1>
      <form role="search" action="/search" className="mt-4 flex gap-2">
        <label htmlFor="q" className="sr-only">Search Prosophic</label>
        <input id="q" name="q" type="search" defaultValue={results.query} maxLength={SEARCH_MAX} autoFocus placeholder="People, posts, places, topics" className="field" />
        <button type="submit" className="button button-primary">Search</button>
      </form>
      <p className="hint mt-2">
        For news headlines, search on the <Link href="/news" className="link">News</Link> page.
      </p>

      {nothing ? <p className="card mt-6 p-6 text-ink-soft">Nothing matches “{results.query}”.</p> : null}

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

      {results.places.length || results.topics.length ? (
        <section aria-labelledby="places-topics" className="mt-8">
          <h2 id="places-topics" className="kicker border-b-2 border-ink pb-2">Places and topics</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {results.places.map((place) => (
              <li key={`place-${place.slug}`}><Link href={`/local/${place.slug}`} className="button button-small">{place.name} · {plural(place.posts, "post")}</Link></li>
            ))}
            {results.topics.map((topic) => (
              <li key={`topic-${topic.slug}`}><Link href={`/debate?topic=${topic.slug}`} className="button button-small">{topic.name} · {plural(topic.posts, "post")}</Link></li>
            ))}
          </ul>
        </section>
      ) : null}

      {results.posts.length ? (
        <section aria-labelledby="posts" className="mt-8">
          <h2 id="posts" className="kicker border-b-2 border-ink pb-2">Posts</h2>
          <p className="hint mt-2">The better evidenced first, then the newer.</p>
          <div className="mt-3"><PostList posts={results.posts} now={now} empty="" /></div>
        </section>
      ) : null}
    </div>
  );
}
