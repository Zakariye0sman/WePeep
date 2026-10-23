// The people and places a person follows, the latest first (lib/accounts/profile.ts), unless they keep the list to themselves
// (Settings, "Privacy"). The news topics they chose are their own reading, and are not shown.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PeopleList } from "@/components/people/people-list";
import { db } from "@/lib/db";
import { followingOf } from "@/lib/accounts/profile";
import { getViewer } from "@/lib/accounts/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/u/[username]/following">): Promise<Metadata> {
  return { title: `Followed by @${decodeURIComponent((await params).username)}` };
}

export default async function FollowingPage({ params, searchParams }: PageProps<"/u/[username]/following">) {
  const { username } = await params;
  const query = await searchParams;
  const page = Math.max(0, Number(Array.isArray(query.page) ? query.page[0] : query.page) || 0);
  const person = await db.user.findUnique({ where: { username: decodeURIComponent(username).toLowerCase() }, select: { id: true, username: true, showFollows: true } });
  if (!person?.username) notFound();
  const viewer = await getViewer();
  const here = `/u/${person.username}/following`;
  if (!person.showFollows && viewer?.id !== person.id) {
    return (
      <div className="max-w-2xl">
        <h1 className="headline text-3xl app:sr-only">Followed by @{person.username}</h1>
        <p className="card mt-4 p-6 text-ink-soft app:mt-0">@{person.username} keeps this list to themselves.</p>
      </div>
    );
  }
  const { people, places, more } = await followingOf(person.id, page);
  return (
    <div className="max-w-2xl">
      <h1 className="headline text-3xl app:sr-only">Followed by @{person.username}</h1>
      <div className="mt-4 app:mt-0">
        <PeopleList people={people} empty={places.length ? "No people." : "They follow nobody yet."} />
      </div>
      {places.length ? (
        <section aria-labelledby="places-title" className="mt-6">
          <h2 id="places-title" className="kicker">Places</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {places.map((place) => (
              <li key={place.slug}>
                <Link href={`/discover/${place.slug}`} className="button button-small">{place.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {page > 0 || more ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={`${here}?page=${page - 1}`} className="button">Before</Link> : <span />}
          {more ? <Link href={`${here}?page=${page + 1}`} className="button">More</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
