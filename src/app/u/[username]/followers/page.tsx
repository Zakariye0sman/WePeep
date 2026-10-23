// Who follows a person, the latest first (lib/accounts/profile.ts), unless they keep the list to themselves (Settings,
// "Privacy"): then how many is on their profile, and who is not shown.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PeopleList } from "@/components/people/people-list";
import { db } from "@/lib/db";
import { followersOf } from "@/lib/accounts/profile";
import { getViewer } from "@/lib/accounts/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/u/[username]/followers">): Promise<Metadata> {
  return { title: `Followers of @${decodeURIComponent((await params).username)}` };
}

export default async function FollowersPage({ params, searchParams }: PageProps<"/u/[username]/followers">) {
  const { username } = await params;
  const query = await searchParams;
  const page = Math.max(0, Number(Array.isArray(query.page) ? query.page[0] : query.page) || 0);
  const person = await db.user.findUnique({ where: { username: decodeURIComponent(username).toLowerCase() }, select: { id: true, username: true, showFollows: true } });
  if (!person?.username) notFound();
  const viewer = await getViewer();
  const here = `/u/${person.username}/followers`;
  if (!person.showFollows && viewer?.id !== person.id) {
    return (
      <div className="max-w-2xl">
        <h1 className="headline text-3xl app:sr-only">Followers of @{person.username}</h1>
        <p className="card mt-4 p-6 text-ink-soft app:mt-0">@{person.username} keeps this list to themselves.</p>
      </div>
    );
  }
  const { people, more } = await followersOf(person.id, page);
  return (
    <div className="max-w-2xl">
      <h1 className="headline text-3xl app:sr-only">Followers of @{person.username}</h1>
      <div className="mt-4 app:mt-0">
        <PeopleList people={people} empty="Nobody follows them yet." />
      </div>
      {page > 0 || more ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={`${here}?page=${page - 1}`} className="button">Before</Link> : <span />}
          {more ? <Link href={`${here}?page=${page + 1}`} className="button">More</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
