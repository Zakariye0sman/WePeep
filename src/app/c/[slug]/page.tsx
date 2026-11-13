// One community (lib/social/communities.ts): what it is, who may post, and what its members posted in it, newest first.
// For its admins, a panel to take a post or a member out.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { joinCommunityAction, manageMemberAction, takeOutOfCommunityAction } from "@/app/actions";
import { PostList } from "@/components/posts/post-card";
import { MorePosts } from "@/components/feed/more-posts";
import { moreOfCommunity } from "@/app/feed-actions";
import { ShareButton } from "@/components/posts/share-button";
import { db } from "@/lib/db";
import { getViewer } from "@/lib/accounts/session";
import { savedAmong } from "@/lib/posts/saves";
import { communityPage, membersOf } from "@/lib/social/communities";
import { excerpt, plural } from "@/lib/site/format";
import { shareMeta } from "@/lib/site/share";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/c/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const community = await db.community.findUnique({ where: { slug }, select: { name: true, about: true } });
  return community ? shareMeta({ title: community.name, description: community.about ?? `A community on WePeep.` }) : { title: "Community" };
}

export default async function CommunityPage({ params, searchParams }: PageProps<"/c/[slug]">) {
  const { slug } = await params;
  const asked = (await searchParams).page;
  const page = Math.max(0, Number(Array.isArray(asked) ? asked[0] : asked) || 0);
  const viewer = await getViewer();
  const now = new Date();
  const found = await communityPage(slug, viewer?.id ?? null, page, now);
  if (!found) notFound();
  const { community, member, admin, posts, more } = found;
  const saved = await savedAmong(viewer?.id, posts.map((post) => post.id));
  const members = admin ? await membersOf(community.id) : [];
  const here = `/c/${community.slug}`;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="headline text-3xl">{community.name}</h1>
      <p className="mt-1 text-sm text-ink-soft">
        {plural(community.members, "member")}
        {community.location ? <> · <Link href={`/discover/${community.location.slug}`} className="hover:underline">{community.location.name}</Link></> : null}
      </p>
      {community.about ? <p className="mt-2">{community.about}</p> : null}
      {community.location ? (
        <p className="mt-3 rounded-2xl bg-surface p-3 text-sm" data-place-community>
          Everything reported from {community.location.name} is on <Link href={`/discover/${community.location.slug}`} className="link">its own page</Link>: follow it there. A place&apos;s page is its community now, and new communities are for topics.
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {viewer ? (
          <form action={joinCommunityAction} data-acts>
            <input type="hidden" name="communityId" value={community.id} />
            <input type="hidden" name="join" value={member ? "no" : "yes"} />
            <input type="hidden" name="returnTo" value={here} />
            <button type="submit" className={`button button-small ${member ? "" : "button-primary"}`} aria-pressed={member}>{member ? "Leave" : "Join"}</button>
          </form>
        ) : null}
        {member ? <Link href={`/new?community=${encodeURIComponent(community.id)}`} className="button button-small button-primary" data-acts>Post in it</Link> : null}
        <ShareButton path={here} title={community.name} />
      </div>

      <div className="mt-6">
        <PostList posts={posts} now={now} saved={saved} empty="Nothing has been posted here yet." emptyPeeper="curious" />
      </div>
      {/* (the pages after the first come in as the reader scrolls: components/feed/more-posts.tsx) */}
      {page === 0 && more ? (
        <MorePosts key={now.toISOString()} loadAction={moreOfCommunity.bind(null, slug)} href={here} />
      ) : page > 0 || more ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={`${here}?page=${page - 1}`} className="button">Newer</Link> : <span />}
          {more ? <Link href={`${here}?page=${page + 1}`} className="button">Older</Link> : <span />}
        </nav>
      ) : null}

      {admin ? (
        <details className="card mt-6 p-4" data-community-admin data-acts>
          <summary className="cursor-pointer font-semibold">Look after this community</summary>
          {posts.length ? (
            <>
              <h2 className="kicker mt-3">Posts on this page</h2>
              <ul className="mt-1 divide-y divide-rule">
                {posts.map((post) => (
                  <li key={post.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{post.headline || excerpt(post.body, 80)}</span>
                    <form action={takeOutOfCommunityAction}>
                      <input type="hidden" name="postId" value={post.id} />
                      <button type="submit" className="button button-small" title="It stays up, outside this community">Take out</button>
                    </form>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <h2 className="kicker mt-3">Members</h2>
          <ul className="mt-1 divide-y divide-rule">
            {members.map(({ role, user }) => (
              <li key={user.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate">@{user.username}{role === "ADMIN" ? " (admin)" : ""}</span>
                {user.id === viewer?.id || role === "ADMIN" ? null : (
                  <span className="flex gap-2">
                    <form action={manageMemberAction}>
                      <input type="hidden" name="communityId" value={community.id} />
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="to" value="admin" />
                      <button type="submit" className="button button-small">Make admin</button>
                    </form>
                    <form action={manageMemberAction}>
                      <input type="hidden" name="communityId" value={community.id} />
                      <input type="hidden" name="userId" value={user.id} />
                      <input type="hidden" name="to" value="out" />
                      <button type="submit" className="button button-small button-quiet">Take out</button>
                    </form>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
