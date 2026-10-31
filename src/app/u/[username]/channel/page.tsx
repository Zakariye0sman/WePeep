// A broadcast channel (lib/social/channels.ts): its owner's updates, oldest first, open to read. Members react to them;
// its owner writes here and nowhere else writes.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { deleteUpdateAction, joinChannelAction, muteChannelAction, postToChannelAction, reactToUpdateAction } from "@/app/actions";
import { Avatar } from "@/components/people/avatar";
import { ActionForm } from "@/components/shell/action-form";
import { getViewer } from "@/lib/accounts/session";
import { REACTIONS, UPDATE_MAX, channelPage } from "@/lib/social/channels";
import { plural, timeAgo } from "@/lib/site/format";

export const metadata: Metadata = { title: "Channel" };
export const dynamic = "force-dynamic";

export default async function ChannelPage({ params }: PageProps<"/u/[username]/channel">) {
  const { username } = await params;
  const viewer = await getViewer();
  const found = await channelPage(decodeURIComponent(username), viewer?.id ?? null);
  if (!found) notFound();
  const { owner, channel, mine, joined, muted, updates } = found;
  const now = new Date();
  const here = `/u/${owner.username}/channel`;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center gap-3">
        <Avatar person={owner} size={48} />
        <div className="min-w-0">
          <h1 className="headline truncate text-2xl">{channel.name}</h1>
          <p className="text-sm text-ink-soft"><Link href={`/u/${owner.username}`} className="hover:underline">{owner.displayName || `@${owner.username}`}</Link> · {plural(channel.members, "member")}</p>
        </div>
      </div>
      {channel.about ? <p className="mt-2">{channel.about}</p> : null}
      {viewer && !mine ? (
        <div className="mt-3 flex flex-wrap gap-2" data-acts>
          <form action={joinChannelAction}>
            <input type="hidden" name="channelId" value={channel.id} />
            <input type="hidden" name="join" value={joined ? "no" : "yes"} />
            <input type="hidden" name="returnTo" value={here} />
            <button type="submit" className={`button button-small ${joined ? "" : "button-primary"}`} aria-pressed={joined}>{joined ? "Leave" : "Join"}</button>
          </form>
          {joined ? (
            <form action={muteChannelAction}>
              <input type="hidden" name="channelId" value={channel.id} />
              <input type="hidden" name="mute" value={muted ? "no" : "yes"} />
              <input type="hidden" name="returnTo" value={here} />
              <button type="submit" className="button button-small button-quiet" aria-pressed={muted}>{muted ? "Tell me of updates" : "Mute"}</button>
            </form>
          ) : null}
        </div>
      ) : null}
      {mine ? <p className="mt-2 text-sm"><Link href="/you/channel" className="link">Change or close your channel</Link></p> : null}

      {updates.length === 0 ? (
        <div className="card mt-5 p-6 text-ink-soft">No updates yet.</div>
      ) : (
        <ol className="mt-5 space-y-3" data-updates>
          {updates.map((update) => (
            <li key={update.id} className="card p-4">
              <p className="whitespace-pre-wrap">{update.body}</p>
              {update.post ? <p className="mt-2 text-sm"><Link href={`/post/${update.post.id}`} className="link">{update.post.title}</Link></p> : null}
              <p className="mt-2 text-xs text-ink-soft">{timeAgo(update.createdAt, now)}</p>
              {/* (how many of each, never whose) */}
              <div className="mt-2 flex flex-wrap items-center gap-1">
                {(viewer && (joined || mine) ? REACTIONS.map((emoji) => ({ emoji, count: update.reactions.find((one) => one.emoji === emoji)?.count ?? 0 })) : update.reactions).map(({ emoji, count }) => (
                  viewer && (joined || mine) ? (
                    <form key={emoji} action={reactToUpdateAction} data-acts>
                      <input type="hidden" name="updateId" value={update.id} />
                      <input type="hidden" name="emoji" value={update.mine === emoji ? "" : emoji} />
                      <input type="hidden" name="returnTo" value={here} />
                      <button type="submit" aria-pressed={update.mine === emoji} aria-label={`React ${emoji}`} className={`rounded-full border px-2 py-0.5 text-sm ${update.mine === emoji ? "border-brand" : "border-rule"}`}>{emoji}{count ? ` ${count}` : ""}</button>
                    </form>
                  ) : (
                    <span key={emoji} className="rounded-full border border-rule px-2 py-0.5 text-sm">{emoji} {count}</span>
                  )
                ))}
                {mine ? (
                  <form action={deleteUpdateAction} className="ml-auto" data-acts>
                    <input type="hidden" name="updateId" value={update.id} />
                    <button type="submit" className="button button-small button-quiet">Take down</button>
                  </form>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}

      {mine ? (
        <ActionForm action={postToChannelAction} submitLabel="Send to your channel" className="card mt-5 space-y-2 p-4">
          <label htmlFor="channel-update" className="label">An update</label>
          <textarea id="channel-update" name="body" required rows={3} maxLength={UPDATE_MAX} className="field" />
          <label htmlFor="channel-link" className="label">A link to a post on Prosophic (optional)</label>
          <input id="channel-link" name="link" inputMode="url" autoComplete="off" className="field" />
          <p className="hint">Members are told of each update, unless they muted your channel.</p>
        </ActionForm>
      ) : null}
    </div>
  );
}
