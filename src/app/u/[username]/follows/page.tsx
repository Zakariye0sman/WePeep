// Who follows a person, and the people and places they follow, the latest first (lib/accounts/profile.ts): one page with
// two tabs since 5 November 2026 (fewer screens), unless they keep the lists to themselves (Settings, "Privacy"): then how
// many is on their profile, and who is not shown. The news topics they chose are their own reading, and are not shown.
// The third tab is the lists of people they made (lib/social/lists.ts): their public ones, which are starter packs,
// and to themselves their private ones too, with the way to make another. Keeping who they follow to themselves does not
// hide a list they made public.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { createListAction } from "@/app/actions";
import { PeopleList } from "@/components/people/people-list";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { followersOf, followingOf } from "@/lib/accounts/profile";
import { getViewer } from "@/lib/accounts/session";
import { plural } from "@/lib/site/format";
import { tagHref } from "@/lib/posts/tags";
import { LISTS_MAX, LIST_ABOUT_MAX, LIST_NAME_MAX, listsOf } from "@/lib/social/lists";

export const dynamic = "force-dynamic";

type Tab = "followers" | "following" | "lists";
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export async function generateMetadata({ params, searchParams }: PageProps<"/u/[username]/follows">): Promise<Metadata> {
  const who = `@${decodeURIComponent((await params).username)}`;
  const tab = one((await searchParams).tab);
  return { title: tab === "following" ? `Followed by ${who}` : tab === "lists" ? `Lists by ${who}` : `Followers of ${who}` };
}

export default async function FollowsPage({ params, searchParams }: PageProps<"/u/[username]/follows">) {
  const { username } = await params;
  const query = await searchParams;
  const tab: Tab = one(query.tab) === "following" ? "following" : one(query.tab) === "lists" ? "lists" : "followers";
  const page = Math.max(0, Number(one(query.page)) || 0);
  const person = await db.user.findUnique({ where: { username: decodeURIComponent(username).toLowerCase() }, select: { id: true, username: true, showFollows: true } });
  if (!person?.username) notFound();
  const viewer = await getViewer();
  const here = `/u/${person.username}/follows`;
  const tabs = (
    <nav aria-label="Followers, following and lists" className="mt-2 flex gap-2 app:mt-0">
      {(["followers", "following", "lists"] as const).map((each) => (
        <Link key={each} href={`${here}?tab=${each}`} aria-current={tab === each ? "page" : undefined} className={`button button-small ${tab === each ? "button-primary" : ""}`}>
          {each === "followers" ? "Followers" : each === "following" ? "Following" : "Lists"}
        </Link>
      ))}
    </nav>
  );
  const title = tab === "followers" ? `Followers of @${person.username}` : tab === "following" ? `Followed by @${person.username}` : `Lists by @${person.username}`;
  if (tab === "lists") {
    const own = viewer?.id === person.id;
    const lists = await listsOf(person.id, viewer?.id ?? null);
    return (
      <div className="max-w-2xl">
        <h1 className="headline text-3xl app:sr-only">{title}</h1>
        {tabs}
        {lists.length ? (
          <ul className="card mt-4 divide-y divide-rule overflow-hidden">
            {lists.map((list) => (
              <li key={list.id}>
                <Link href={`/lists/${list.id}`} className="block p-3 hover:bg-surface">
                  <span className="block font-semibold">{list.name}{list.public ? "" : " · private"}</span>
                  <span className="block text-sm text-ink-soft">{plural(list.members, "person", "people")}{list.about ? ` · ${list.about}` : ""}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card mt-4 p-6 text-ink-soft">{own ? "You have made no lists yet." : `@${person.username} has shared no lists.`}</p>
        )}
        {own ? (
          <details className="mt-5" open={!lists.length}>
            <summary className="link cursor-pointer">Make a list</summary>
            <div className="mt-3 rounded-2xl bg-surface p-4">
              <p className="text-sm">People whose posts you want together: your neighbourhood&apos;s reporters, a beat, a newsroom&apos;s team. A public list is a starter pack: anyone may follow everyone on it at once.</p>
              <ActionForm action={createListAction} submitLabel="Make the list" submitClassName="button button-small" className="mt-3 space-y-3">
                <label className="block">
                  <span className="label">Name</span>
                  <input name="name" required maxLength={LIST_NAME_MAX} className="field" />
                </label>
                <label className="block">
                  <span className="label">What it is about (optional)</span>
                  <textarea name="about" rows={2} maxLength={LIST_ABOUT_MAX} className="field" />
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="public" className="h-4 w-4 accent-[color:var(--brand)]" /> Anyone may see it, share it and follow everyone on it
                </label>
              </ActionForm>
              <p className="hint mt-1">Up to {LISTS_MAX} lists. You add people on the list&apos;s own page.</p>
            </div>
          </details>
        ) : null}
      </div>
    );
  }
  if (!person.showFollows && viewer?.id !== person.id) {
    return (
      <div className="max-w-2xl">
        <h1 className="headline text-3xl app:sr-only">{title}</h1>
        {tabs}
        <p className="card mt-4 p-6 text-ink-soft">@{person.username} keeps this list to themselves.</p>
      </div>
    );
  }
  const shown = tab === "followers" ? { ...(await followersOf(person.id, page)), places: [], tags: [] } : await followingOf(person.id, page);
  const pageAt = (at: number) => `${here}?tab=${tab}&page=${at}`;
  return (
    <div className="max-w-2xl">
      <h1 className="headline text-3xl app:sr-only">{title}</h1>
      {tabs}
      <div className="mt-4">
        <PeopleList people={shown.people} empty={tab === "followers" ? "Nobody follows them yet." : shown.places.length || shown.tags.length ? "No people." : "They follow nobody yet."} />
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
      {shown.tags.length ? (
        <section aria-labelledby="tags-title" className="mt-6">
          <h2 id="tags-title" className="kicker">Hashtags</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {shown.tags.map((tag) => (
              <li key={tag}>
                <Link href={tagHref(tag)} className="button button-small">#{tag}</Link>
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
