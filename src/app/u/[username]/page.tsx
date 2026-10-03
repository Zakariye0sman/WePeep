// A person's profile: who they say they are (a pseudonym is fine), and their record -- what has become of the claims
// they made. The record is counts, taken from the database as it stands; it is not a score and nobody is ranked by it.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { deleteAccountAction, updateProfileAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { StatusBadge } from "@/components/badge";
import { FollowButton } from "@/components/follow-button";
import { PlaceField } from "@/components/place-field";
import { PostList } from "@/components/post-card";
import type { ClaimStatus } from "@/lib/claims/status";
import { db } from "@/lib/db";
import { dayOnly, plural } from "@/lib/format";
import { knownPlaceNames } from "@/lib/places/home";
import { PAGE_SIZE, postsBy, trackRecord } from "@/lib/posts/queries";
import { getViewer } from "@/lib/session";

export const dynamic = "force-dynamic";

const ORDER: ClaimStatus[] = ["CORROBORATED", "SUPPORTED", "DISPUTED", "CONTRADICTED", "UNSUPPORTED"];

export async function generateMetadata({ params }: PageProps<"/u/[username]">): Promise<Metadata> {
  const { username } = await params;
  return { title: `@${decodeURIComponent(username)}` };
}

export default async function ProfilePage({ params, searchParams }: PageProps<"/u/[username]">) {
  const { username } = await params;
  const query = await searchParams;
  const page = Math.max(0, Number(Array.isArray(query.page) ? query.page[0] : query.page) || 0);
  const person = await db.user.findUnique({
    where: { username: decodeURIComponent(username).toLowerCase() },
    select: { id: true, username: true, displayName: true, bio: true, role: true, createdAt: true, homeLocation: { select: { slug: true, name: true } }, _count: { select: { followers: true } } },
  });
  if (!person || !person.username) notFound();
  const viewer = await getViewer();
  const now = new Date();
  const [record, found, follow] = await Promise.all([
    trackRecord(person.id),
    postsBy(person.id, page),
    viewer ? db.follow.findFirst({ where: { followerId: viewer.id, userId: person.id }, select: { id: true } }) : null,
  ]);
  const own = viewer?.id === person.id;
  const here = `/u/${person.username}`;

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="headline text-3xl">{person.displayName || `@${person.username}`}</h1>
          <p className="text-ink-soft">
            @{person.username}
            {person.role !== "USER" ? ` · ${person.role === "ADMIN" ? "Administrator" : "Moderator"}` : ""} · joined {dayOnly(person.createdAt)} · {plural(person._count.followers, "follower")}
          </p>
          {person.homeLocation ? (
            <p className="text-sm text-ink-soft">
              Reports from <Link href={`/local/${person.homeLocation.slug}`} className="link">{person.homeLocation.name}</Link>
            </p>
          ) : null}
        </div>
        {own ? null : (
          <div className="flex flex-wrap gap-2">
            <FollowButton kind="user" id={person.id} following={Boolean(follow)} returnTo={here} what={`@${person.username}`} />
            <Link href={`/messages/new?to=${person.username}`} className="button button-small">Message</Link>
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

      {own ? (
        <details className="mt-4">
          <summary className="link cursor-pointer">Edit your name, bio and place</summary>
          <ActionForm action={updateProfileAction} submitLabel="Save" className="mt-3 space-y-3" resetOnSuccess={false}>
            <div>
              <label htmlFor="displayName" className="label">Display name (optional)</label>
              <input id="displayName" name="displayName" maxLength={60} defaultValue={person.displayName ?? ""} className="field" />
              <p className="hint mt-1">It does not have to be your real name.</p>
            </div>
            <div>
              <label htmlFor="bio" className="label">About you (optional)</label>
              <textarea id="bio" name="bio" rows={3} maxLength={500} defaultValue={person.bio ?? ""} className="field" />
            </div>
            <PlaceField
              id="home-place"
              label="Your place (optional)"
              places={await knownPlaceNames()}
              defaultValue={person.homeLocation?.name ?? ""}
              hint="The Local tab on Home shows it, and it is shown above. Empty it to remove it. Only the place's name is kept, never where you are."
            />
          </ActionForm>
        </details>
      ) : null}
      {own ? (
        <details className="mt-2">
          <summary className="link cursor-pointer">Delete your account</summary>
          <div className="mt-3 rounded-lg border border-rule-strong p-4">
            <p className="font-semibold">This cannot be undone.</p>
            <p className="mt-1 text-sm">
              Deleting your account permanently removes your posts and replies and the discussion under them, your claims and their analyses, evidence you attached to anyone&apos;s claims, your uploaded files, the private messages you sent, and your likes, follows and flags. Your username becomes free for someone else to take. <Link href="/privacy#rights" className="link">Privacy Policy</Link>
            </p>
            <ActionForm action={deleteAccountAction} submitLabel="Delete my account for good" className="mt-3" submitClassName="button" resetOnSuccess={false}>
              <label htmlFor="confirm-delete" className="label">Type your username, {person.username}, to confirm</label>
              <input id="confirm-delete" name="confirm" required autoComplete="off" autoCapitalize="none" spellCheck={false} className="field" />
            </ActionForm>
          </div>
        </details>
      ) : null}

      <section aria-labelledby="posts-title" className="mt-8">
        <h2 id="posts-title" className="headline text-2xl">Posts</h2>
        <p className="hint mt-1">Newest first. Everything this person posted is here, whatever its evidence.</p>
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
