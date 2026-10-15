// A person's profile: who they say they are (a pseudonym is fine), and their record -- what has become of the claims
// they made. The record is counts, taken from the database as it stands; it is not a score and nobody is ranked by it.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { blockAction } from "@/app/actions";
import { Avatar } from "@/components/avatar";
import { StatusBadge } from "@/components/badge";
import { FollowButton } from "@/components/follow-button";
import { PostList } from "@/components/post-card";
import { ShareButton } from "@/components/share-button";
import type { ClaimStatus } from "@/lib/claims/status";
import { db } from "@/lib/db";
import { dayOnly, plural } from "@/lib/format";
import { PAGE_SIZE, postsBy, trackRecord } from "@/lib/posts/queries";
import { getViewer } from "@/lib/session";
import { shareMeta } from "@/lib/share";

export const dynamic = "force-dynamic";

const ORDER: ClaimStatus[] = ["CORROBORATED", "SUPPORTED", "DISPUTED", "CONTRADICTED", "UNSUPPORTED"];

export async function generateMetadata({ params }: PageProps<"/u/[username]">): Promise<Metadata> {
  const { username } = await params;
  const name = decodeURIComponent(username);
  const person = await db.user.findUnique({ where: { username: name }, select: { username: true, displayName: true, bio: true, avatarId: true } });
  if (!person?.username) return { title: `@${name}` };
  return shareMeta({
    title: person.displayName ? `${person.displayName} (@${person.username})` : `@${person.username}`,
    description: person.bio || undefined,
    picture: person.avatarId ? `/media/${person.avatarId}/small` : null,
  });
}

export default async function ProfilePage({ params, searchParams }: PageProps<"/u/[username]">) {
  const { username } = await params;
  const query = await searchParams;
  const page = Math.max(0, Number(Array.isArray(query.page) ? query.page[0] : query.page) || 0);
  const person = await db.user.findUnique({
    where: { username: decodeURIComponent(username).toLowerCase() },
    select: { id: true, username: true, displayName: true, bio: true, role: true, createdAt: true, avatarId: true, showPlace: true, homeLocation: { select: { slug: true, name: true } }, _count: { select: { followers: true } } },
  });
  if (!person || !person.username) notFound();
  const viewer = await getViewer();
  const now = new Date();
  const [record, found, follow, block] = await Promise.all([
    trackRecord(person.id),
    postsBy(person.id, page),
    viewer ? db.follow.findFirst({ where: { followerId: viewer.id, userId: person.id }, select: { id: true } }) : null,
    viewer ? db.block.findUnique({ where: { blockerId_blockedId: { blockerId: viewer.id, blockedId: person.id } }, select: { blockerId: true } }) : null,
  ]);
  const own = viewer?.id === person.id;
  // (their place is on their profile only if they chose to show it; they always see it themselves)
  const place = person.showPlace || own ? person.homeLocation : null;
  const here = `/u/${person.username}`;

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar person={person} size={72} />
          <div className="min-w-0">
            <h1 className="headline text-3xl">{person.displayName || `@${person.username}`}</h1>
            <p className="text-ink-soft">
              @{person.username}
              {person.role !== "USER" ? ` · ${person.role === "ADMIN" ? "Administrator" : "Moderator"}` : ""} · joined {dayOnly(person.createdAt)} · {plural(person._count.followers, "follower")}
            </p>
            {place ? (
              <p className="text-sm text-ink-soft">
                Reports from <Link href={`/discover/${place.slug}`} className="link">{place.name}</Link>
              </p>
            ) : null}
          </div>
        </div>
        {own ? (
          // (your own profile: changing your name, a line about you, your place, and the rest is on the Settings screen)
          <div className="flex flex-wrap gap-2">
            <Link href="/settings" className="button button-small" data-acts>Settings</Link>
            <ShareButton path={`/u/${person.username}`} title={person.displayName || `@${person.username}`} />
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <FollowButton kind="user" id={person.id} following={Boolean(follow)} returnTo={here} what={`@${person.username}`} />
            <Link href={`/messages/new?to=${person.username}`} className="button button-small" data-acts>Message</Link>
            <ShareButton path={`/u/${person.username}`} title={person.displayName || `@${person.username}`} />
            {viewer ? (
              <form action={blockAction} data-acts>
                <input type="hidden" name="userId" value={person.id} />
                <input type="hidden" name="block" value={block ? "no" : "yes"} />
                <input type="hidden" name="returnTo" value={here} />
                <button type="submit" className="button button-small button-quiet" aria-pressed={Boolean(block)}>{block ? "Unblock" : "Block"}</button>
              </form>
            ) : null}
          </div>
        )}
      </div>
      {person.bio ? <p className="mt-3 whitespace-pre-wrap">{person.bio}</p> : null}

      <section aria-labelledby="record-title" className="card mt-5 p-4">
        <h2 id="record-title" className="kicker">Evidence record</h2>
        {record.claims === 0 ? (
          <p className="mt-2 text-ink-soft">No claims made yet.</p>
        ) : (
          <>
            <p className="mt-2">
              {plural(record.claims, "claim")} made across {plural(record.posts, "post")}. As they stand today:
            </p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {ORDER.filter((status) => record.byStatus[status] > 0).map((status) => (
                <li key={status}>
                  <StatusBadge status={status} count={record.byStatus[status]} />
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-3 text-sm">
          Attached {plural(record.evidenceGiven, "piece")} of evidence to other people&apos;s claims and {plural(record.challengesMade, "piece")} of counter-evidence. Marked as helpful {plural(record.helpfulMarks, "time")}.
        </p>
        <p className="hint mt-2">A count of what happened to this person&apos;s claims, not a rating of the person. Badges change as evidence is added.</p>
      </section>

      <section aria-labelledby="posts-title" className="mt-8">
        <h2 id="posts-title" className="headline text-2xl">Posts</h2>
        <p className="hint mt-1">Newest first. Everything this person posted or reposted is here, whatever its evidence.</p>
        <div className="mt-3">
          <PostList posts={found.slice(0, PAGE_SIZE)} now={now} empty="Nothing posted yet." />
        </div>
        {page > 0 || found.length > PAGE_SIZE ? (
          <nav aria-label="Pages" className="mt-6 flex justify-between">
            {page > 0 ? <Link href={`${here}?page=${page - 1}`} className="button">Newer</Link> : <span />}
            {found.length > PAGE_SIZE ? <Link href={`${here}?page=${page + 1}`} className="button">Older</Link> : <span />}
          </nav>
        ) : null}
      </section>
    </div>
  );
}
