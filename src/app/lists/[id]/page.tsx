// A list (lib/social/lists.ts): the posts of the people someone chose, the newest first, and who they are. A public one
// is a starter pack: anyone may share it and follow everyone on it at once. Its owner changes it here: who is on it,
// its name, what it is about, and whether anyone else may see it.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { addToListAction, deleteListAction, followAllAction, removeFromListAction, updateListAction } from "@/app/actions";
import { Avatar } from "@/components/people/avatar";
import { PostList } from "@/components/posts/post-card";
import { ShareButton } from "@/components/posts/share-button";
import { ActionForm } from "@/components/shell/action-form";
import { getViewer } from "@/lib/accounts/session";
import { savedAmong } from "@/lib/posts/saves";
import { plural } from "@/lib/site/format";
import { shareMeta } from "@/lib/site/share";
import { LIST_ABOUT_MAX, LIST_MEMBERS_MAX, LIST_NAME_MAX, listFor, listPosts } from "@/lib/social/lists";

export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export async function generateMetadata({ params }: PageProps<"/lists/[id]">): Promise<Metadata> {
  const list = await listFor((await params).id, null);
  if (!list) return { title: "List" };
  return shareMeta({ title: `${list.name}: a list by @${list.owner.username}`, description: list.about || `${plural(list.members.length, "person", "people")} to follow on WePeop.` });
}

export default async function ListPage({ params, searchParams }: PageProps<"/lists/[id]">) {
  const { id } = await params;
  const page = Math.max(0, Number(one((await searchParams).page)) || 0);
  const viewer = await getViewer();
  const list = await listFor(id, viewer?.id ?? null);
  if (!list) notFound();
  const own = viewer?.id === list.ownerId;
  const now = new Date();
  const { posts, more } = await listPosts(list.id, viewer?.id ?? null, page);
  const saved = await savedAmong(viewer?.id, posts.map((post) => post.id));
  return (
    <div className="max-w-3xl">
      <p className="kicker">{list.public ? "List" : "Private list"}</p>
      <h1 className="headline mt-1 text-3xl">{list.name}</h1>
      {list.about ? <p className="mt-2">{list.about}</p> : null}
      <p className="mt-2 text-sm text-ink-soft">
        By <Link href={`/u/${list.owner.username}`} className="link">{list.owner.displayName || `@${list.owner.username}`}</Link> · {plural(list.members.length, "person", "people")}
      </p>
      <div className="mt-4 flex flex-wrap items-start gap-2">
        {/* (a starter pack: everyone on it, followed at once) */}
        {viewer && list.members.some((member) => member.id !== viewer.id) ? (
          <ActionForm action={followAllAction} submitLabel="Follow all" submitClassName="button button-primary" className="-mt-3" resetOnSuccess={false}>
            <input type="hidden" name="listId" value={list.id} />
          </ActionForm>
        ) : null}
        {!viewer ? <Link href={`/signin?callbackUrl=${encodeURIComponent(`/lists/${list.id}`)}`} className="button button-primary">Sign in to follow them all</Link> : null}
        {list.public ? <ShareButton path={`/lists/${list.id}`} title={list.name} text={list.about ?? undefined} /> : null}
      </div>

      <section aria-labelledby="people-title" className="mt-6">
        <h2 id="people-title" className="kicker border-b-2 border-ink pb-2">On it</h2>
        {list.members.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {list.members.map((member) => (
              <li key={member.id} className="flex items-center gap-1 rounded-full border border-rule bg-raised py-1 pl-1 pr-2 text-sm">
                <Link href={`/u/${member.username}`} className="flex items-center gap-2 hover:underline">
                  <Avatar person={member} size={28} />
                  {member.displayName || `@${member.username}`}
                </Link>
                {own ? (
                  <form action={removeFromListAction} data-acts>
                    <input type="hidden" name="listId" value={list.id} />
                    <input type="hidden" name="userId" value={member.id} />
                    <button type="submit" className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-surface" aria-label={`Take ${member.displayName || member.username} off the list`} title="Take off the list">
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-ink-soft">Nobody is on it yet.</p>
        )}
        {own ? (
          <ActionForm action={addToListAction} submitLabel="Add" submitClassName="button button-small" className="mt-3 flex flex-wrap items-end gap-2">
            <input type="hidden" name="listId" value={list.id} />
            <label className="grow">
              <span className="label">Add someone, by their username</span>
              <input name="username" required maxLength={31} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="@username" className="field" />
            </label>
          </ActionForm>
        ) : null}
        {own ? <p className="hint mt-1">Up to {LIST_MEMBERS_MAX} people. Nobody is told they were put on a list.</p> : null}
      </section>

      <section aria-labelledby="posts-title" className="mt-8">
        <h2 id="posts-title" className="kicker border-b-2 border-ink pb-2">Their posts</h2>
        <div className="mt-3">
          <PostList posts={posts} now={now} saved={saved} empty={list.members.length ? "Nothing posted by them yet." : "Add people to see their posts here."} />
        </div>
        {page > 0 || more ? (
          <nav aria-label="Pages" className="mt-6 flex justify-between">
            {page > 0 ? <Link href={`/lists/${list.id}?page=${page - 1}`} className="button">Newer</Link> : <span />}
            {more ? <Link href={`/lists/${list.id}?page=${page + 1}`} className="button">Older</Link> : <span />}
          </nav>
        ) : null}
        <p className="hint mt-3">Anonymous posts are never in a list: who is on it would say whose they were.</p>
      </section>

      {own ? (
        <details className="mt-8">
          <summary className="link cursor-pointer">Change this list</summary>
          <div className="mt-3 rounded-2xl bg-surface p-4">
            <ActionForm action={updateListAction} submitLabel="Save" submitClassName="button button-small" className="space-y-3" resetOnSuccess={false}>
              <input type="hidden" name="listId" value={list.id} />
              <label className="block">
                <span className="label">Name</span>
                <input name="name" required maxLength={LIST_NAME_MAX} defaultValue={list.name} className="field" />
              </label>
              <label className="block">
                <span className="label">What it is about (optional)</span>
                <textarea name="about" rows={2} maxLength={LIST_ABOUT_MAX} defaultValue={list.about ?? ""} className="field" />
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="public" defaultChecked={list.public} className="h-4 w-4 accent-[color:var(--brand)]" /> Anyone may see it, share it and follow everyone on it
              </label>
            </ActionForm>
            <form action={deleteListAction} className="mt-4" data-acts>
              <input type="hidden" name="listId" value={list.id} />
              <button type="submit" className="button button-small">Delete this list</button>
            </form>
            <p className="hint mt-1">The people on it are not told, and stay followed by whoever followed them.</p>
          </div>
        </details>
      ) : null}
    </div>
  );
}
