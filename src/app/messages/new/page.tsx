// Starting a message: to someone (?to=<username>), and optionally with something to share -- a news article from the
// News page (?url=&title=&source=) or a post here (?post=<id>).
import type { Metadata } from "next";
import Link from "next/link";

import { sendMessageAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { SharedCard } from "@/components/messages/shared-card";
import { db } from "@/lib/db";
import { excerpt } from "@/lib/site/format";
import { MESSAGE_MAX } from "@/lib/messages/limits";
import { conversationsFor, whyNotMessage } from "@/lib/messages";
import { requireViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "New message" };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

function isWebAddress(value: string): boolean {
  if (!value || value.length > 2000) return false;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export default async function NewMessagePage({ searchParams }: PageProps<"/messages/new">) {
  const query = await searchParams;
  const back = `/messages/new?${new URLSearchParams(Object.entries(query).map(([key, value]) => [key, one(value)])).toString()}`;
  const viewer = await requireViewer(back);

  // what is being shared, if anything (plain text from the address, shown and sent as plain text)
  const url = one(query.url);
  const article = isWebAddress(url) ? { url, title: one(query.title).trim().slice(0, 300) || url, source: one(query.source).trim().slice(0, 120) || null } : null;
  const postId = one(query.post);
  const sharedPost = !article && postId ? await db.post.findUnique({ where: { id: postId }, select: { id: true, headline: true, body: true, removedAt: true, anonymous: true, author: { select: { username: true } } } }) : null;
  const post = sharedPost && !sharedPost.removedAt ? { id: sharedPost.id, title: sharedPost.headline || excerpt(sharedPost.body, 100), by: sharedPost.anonymous ? null : sharedPost.author.username } : null;
  const sharing = Boolean(article || post);
  // (the Inbox's "New group chat": the same form, asking for several people and a name)
  const group = one(query.group) === "1" && !sharing;

  // who it is for
  const toName = one(query.to).replace(/^@/, "").toLowerCase();
  const to = toName ? await db.user.findUnique({ where: { username: toName }, select: { id: true, username: true, displayName: true } }) : null;
  const closed = to ? await whyNotMessage(viewer.id, to.id) : null;
  const recent = to ? [] : (await conversationsFor(viewer.id)).filter((conversation) => conversation.other?.username).slice(0, 8);

  return (
    <div className="max-w-xl">
      <h1 className="headline text-3xl">{sharing ? "Send to someone" : group ? "New group chat" : "New message"}</h1>
      <p className="hint mt-1">{group ? "Private: only the people in the group can read it." : "Private: only you and the person you choose can read it."}</p>

      {sharing ? <div className="mt-4"><SharedCard article={article} post={post} /></div> : null}

      {to && closed ? (
        <p role="status" className="card mt-4 p-4">{closed}</p>
      ) : (
        <ActionForm action={sendMessageAction} submitLabel="Send" className="mt-4 space-y-4" resetOnSuccess={false}>
          <input type="hidden" name="returnTo" value={back} />
          {article ? (
            <>
              <input type="hidden" name="shareUrl" value={article.url} />
              <input type="hidden" name="shareTitle" value={article.title} />
              {article.source ? <input type="hidden" name="shareSource" value={article.source} /> : null}
            </>
          ) : null}
          {post ? <input type="hidden" name="sharePostId" value={post.id} /> : null}
          {to ? (
            <p>
              To <strong>{to.displayName || `@${to.username}`}</strong> <span className="text-ink-soft">@{to.username}</span>
              <input type="hidden" name="to" value={to.username ?? ""} />
            </p>
          ) : (
            <div>
              <label htmlFor="to" className="label">{group ? "Who is in it (their usernames)" : "To (their username, or several for a group)"}</label>
              <input id="to" name="to" required maxLength={600} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={group ? "name_one, name_two" : "username, or name_one, name_two"} className="field" list="recent-people" />
              {group ? <p className="hint mt-1">Up to 20 people.</p> : null}
              <label htmlFor="title" className="label mt-3">{group ? "Group name (optional)" : "Group name (optional, for a group)"}</label>
              <input id="title" name="title" maxLength={80} className="field" />
              <datalist id="recent-people">
                {recent.map((conversation) => (
                  <option key={conversation.id} value={conversation.other!.username!}>{conversation.other!.displayName ?? ""}</option>
                ))}
              </datalist>
              {toName && !to ? <p className="error mt-1">There is no one called @{toName} on Prosophic.</p> : null}
              {recent.length && !group ? (
                <p className="mt-2 flex flex-wrap gap-2 text-sm">
                  {recent.map((conversation) => {
                    const params = new URLSearchParams({ ...Object.fromEntries(Object.entries(query).map(([key, value]) => [key, one(value)])), to: conversation.other!.username! });
                    return (
                      <Link key={conversation.id} href={`/messages/new?${params}`} className="button button-small">
                        {conversation.other!.displayName || `@${conversation.other!.username}`}
                      </Link>
                    );
                  })}
                </p>
              ) : null}
            </div>
          )}
          <div>
            <label htmlFor="body" className="label">{sharing ? "Add a note (optional)" : "Message"}</label>
            <textarea id="body" name="body" rows={4} maxLength={MESSAGE_MAX} required={!sharing} className="field" />
          </div>
        </ActionForm>
      )}
    </div>
  );
}
