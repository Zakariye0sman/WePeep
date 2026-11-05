// Who follows a person, and the people and places they follow, the latest first (lib/accounts/profile.ts): one page with
// two tabs since 5 November 2026 (fewer screens), unless they keep the lists to themselves (Settings, "Privacy"): then how
// many is on their profile, and who is not shown. The news topics they chose are their own reading, and are not shown.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PeopleList } from "@/components/people/people-list";
import { db } from "@/lib/db";
import { followersOf, followingOf } from "@/lib/accounts/profile";
import { getViewer } from "@/lib/accounts/session";

export const dynamic = "force-dynamic";

type Tab = "followers" | "following";
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export async function generateMetadata({ params, searchParams }: PageProps<"/u/[username]/follows">): Promise<Metadata> {
  const who = `@${decodeURIComponent((await params).username)}`;
  return { title: one((await searchParams).tab) === "following" ? `Followed by ${who}` : `Followers of ${who}` };
}

export default async function FollowsPage({ params, searchParams }: PageProps<"/u/[username]/follows">) {
  const { username } = await params;
  const query = await searchParams;
  const tab: Tab = one(query.tab) === "following" ? "following" : "followers";
  const page = Math.max(0, Number(one(query.page)) || 0);
  const person = await db.user.findUnique({ where: { username: decodeURIComponent(username).toLowerCase() }, select: { id: true, username: true, showFollows: true } });
  if (!person?.username) notFound();
  const viewer = await getViewer();
  const here = `/u/${person.username}/follows`;
  const tabs = (
    <nav aria-label="Lists" className="mt-2 flex gap-2 app:mt-0">
      {(["followers", "following"] as const).map((each) => (
        <Link key={each} href={`${here}?tab=${each}`} aria-current={tab === each ? "page" : undefined} className={`button button-small ${tab === each ? "button-primary" : ""}`}>
          {each === "followers" ? "Followers" : "Following"}
        </Link>
      ))}
    </nav>
  );
  const title = tab === "followers" ? `Followers of @${person.username}` : `Followed by @${person.username}`;
  if (!person.showFollows && viewer?.id !== person.id) {
    return (
      <div className="max-w-2xl">
        <h1 className="headline text-3xl app:sr-only">{title}</h1>
        {tabs}
        <p className="card mt-4 p-6 text-ink-soft">@{person.username} keeps this list to themselves.</p>
      </div>
    );
  }
  const shown = tab === "followers" ? { ...(await followersOf(person.id, page)), places: [] } : await followingOf(person.id, page);
  const pageAt = (at: number) => `${here}?tab=${tab}&page=${at}`;
  return (
    <div className="max-w-2xl">
      <h1 className="headline text-3xl app:sr-only">{title}</h1>
      {tabs}
      <div className="mt-4">
        <PeopleList people={shown.people} empty={tab === "followers" ? "Nobody follows them yet." : shown.places.length ? "No people." : "They follow nobody yet."} />
      </div>
      {shown.places.length ? (
        <section aria-labelledby="places-title" className="mt-6">
          <h2 id="places-title" className="kicker">Places</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {shown.places.map((place) => (
              <li key={place.slug}>
                <Link href={`/discover/${place.slug}`} className="button button-small">{place.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {page > 0 || shown.more ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={pageAt(page - 1)} className="button">Before</Link> : <span />}
          {shown.more ? <Link href={pageAt(page + 1)} className="button">More</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
