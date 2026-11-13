"use client";

// What opens beside a clip in the feed: its comments, and the form for reporting it. On a phone the comments are a sheet
// from the foot of the screen (the owner's spec, 29 October 2026): it stops at two-thirds of the screen with the video
// shrunk into the space above it, still playing; dragged by its handle it goes to full height, or down and away. On a
// wide screen they are a column beside the clip. A card in a feed opens the same sheet (components/posts/comments-button.tsx).
//
// Above the comments, what is known about the post: its label, what it means, and a verifier's decision (the spec:
// "Context / fact-check section pinned above regular comments"). The reporter can pin one comment over the rest. The
// answers to a comment are folded under "View N replies". Under the box, a row of quick emoji, and a way to answer with
// footage (a reply with pictures or a video, in the editor).
//
// The comments are the clip's replies (lib/posts/comments.ts): the same discussion that is on its own page, in the order
// it was written. Here they can be read, written, answered and liked, one's own as well as other people's. Anyone may
// read them; writing and liking are the app's (the website is for looking around: components/shell/app-only.tsx).
import { useT } from "@/components/shell/language";
import { EMOJI } from "@/lib/site/emoji";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { InlineAvatar } from "@/components/people/avatar";
import { rethinkFor } from "@/lib/posts/rethink";
import { TranslatePost } from "@/components/posts/translate-post";
import { StatusLabel } from "@/components/posts/status-label";
import { useMentions } from "@/components/posts/mentions";
import { ReportForm } from "@/components/posts/report-form";
import { COMMENT_MAX, COMMENTS_SHOWN, nameOf, threadsOf, type Comment, type CommentContext, type CommentList } from "@/lib/posts/comments-rules";
import { timeAgo } from "@/lib/site/format";
import { newClientId } from "@/lib/outbox/logic";
import { kickOutbox, putItem } from "@/lib/outbox/store";
import { useOutbox } from "@/components/composer/outbox";
import { useViewer } from "@/components/shell/signed-in";
import { StatusIcon } from "@/components/shell/status-icon";
import { REPLY_TYPE } from "@/lib/posts/input";

const SIGN_IN = "/signin?callbackUrl=%2Fclips";

/** A post's comments, or null when they could not be read. (Asked twice before giving up: a phone in the street drops a request now and then.) */
async function commentsOf(postId: string): Promise<CommentList | null> {
  for (const wait of [1500, 0]) {
    try {
      const answer = await fetch(`/api/posts/${encodeURIComponent(postId)}/comments`, { cache: "no-store" });
      if (answer.ok) return (await answer.json()) as CommentList;
      if (answer.status < 500) return null;   // (the post is gone: asking again changes nothing)
    } catch {
      /* not reached: tried once more */
    }
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  }
  return null;
}

/** Opens a dialog as soon as it is on the page (above everything, the rest of the page out of reach until it closes). */
function useOpened() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  return dialog;
}

/** Quick emoji under the box: one tap puts it in (the one set of emoji: lib/site/emoji.ts). */
const QUICK = EMOJI;

function OneComment({ comment, to, postId, signedIn, onAnswer, pinned = false, onPin }: { comment: Comment; to: string | null; postId: string; signedIn: boolean; onAnswer: (comment: Comment) => void; pinned?: boolean; onPin?: () => void }) {
  const t = useT();
  const router = useRouter();
  const [liked, setLiked] = useState(comment.liked);
  const [likes, setLikes] = useState(comment.likes);
  const [shown, setShown] = useState(false);
  const name = nameOf(comment.author);

  async function like() {
    if (!signedIn) return router.push(SIGN_IN);
    const was = { liked, likes };
    setLiked(!was.liked);   // (shown at once; put back if the site says no)
    setLikes(was.likes + (was.liked ? -1 : 1));
    try {
      const answer = await fetch(`/api/posts/${encodeURIComponent(comment.id)}/like`, { method: "POST" });
      if (!answer.ok) throw new Error(String(answer.status));
      const now = (await answer.json()) as { liked: boolean; likes: number };
      setLiked(now.liked);
      setLikes(now.likes);
    } catch {
      setLiked(was.liked);
      setLikes(was.likes);
    }
  }

  // (by someone the reader muted, or with a word they muted: folded away until they ask to see it, lib/moderation/mutes.ts)
  if (comment.muted && !shown) {
    return (
      <div data-comment={comment.id}>
        <button type="button" className="flex min-h-9 items-center gap-2 text-sm text-ink-soft hover:text-ink" onClick={() => setShown(true)}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-2.4 3.5M6.6 6.6C4.2 8 2.6 10.2 2 12c1 2.5 5 7 10 7a9.8 9.8 0 0 0 4.4-1" /></svg>
          A muted comment: show it
        </button>
      </div>
    );
  }
  return (
    <div data-comment={comment.id} data-pinned={pinned || undefined}>
      {pinned ? (
        <p className="mb-1 flex items-center gap-2 text-xs font-semibold text-ink-soft">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7" /></svg>
          {t("Pinned by the reporter")}
        </p>
      ) : null}
      <p className="text-sm text-ink-soft">
        {comment.author.username ? <Link href={`/u/${comment.author.username}`} className="font-semibold text-ink hover:underline"><InlineAvatar person={comment.author} />{name}</Link> : <span className="font-semibold text-ink"><InlineAvatar person={comment.author} />{name}</span>}
        {" · "}
        {timeAgo(new Date(comment.createdAt))}
        {comment.edited ? " · edited" : ""}
        {to ? ` · replying to ${to}` : ""}
      </p>
      {/* (held for the reporter's approval: lib/safety/comments.ts; approved or declined on the post's own page) */}
      {comment.waiting ? (
        <p className="mt-1 text-xs font-semibold" data-waiting>
          {t("Waiting for approval: only its writer and the reporter see it.")} <Link href={`/post/${postId}#post-${comment.id}`} className="link font-normal">{t("Open")}</Link>
        </p>
      ) : null}
      {comment.gone ? (
        <p className="mt-1 text-sm italic text-ink-soft">{comment.gone}</p>
      ) : (
        <>
          <p className="mt-1 whitespace-pre-wrap break-words">{comment.body}</p>
          <TranslatePost postId={comment.id} language={comment.language ?? null} short />
          {comment.challenges ? (
            <p className="mt-1 text-sm">
              <Link href={`/post/${postId}#post-${comment.id}`} className="link">{t("Challenges a claim: see the evidence")}</Link>
            </p>
          ) : null}
          <p className="mt-1 flex items-center gap-4 text-sm text-ink-soft">
            <button type="button" className="flex min-h-9 items-center gap-2 font-semibold aria-pressed:text-brand-ink" onClick={() => void like()} aria-pressed={liked} aria-label={liked ? t("Take back your like") : t("Like this comment")} data-acts>
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
              </svg>
              {likes || null}
            </button>
            {/* (on the website, where nobody likes anything: how many did) */}
            {likes ? <span className="app:hidden">{likes === 1 ? "1 like" : `${likes} likes`}</span> : null}
            <button type="button" className="min-h-9 font-semibold" onClick={() => onAnswer(comment)} data-acts>{t("Reply")}</button>
            {onPin ? <button type="button" className="min-h-9 font-semibold" onClick={onPin} data-acts>{pinned ? t("Unpin") : t("Pin")}</button> : null}
          </p>
        </>
      )}
    </div>
  );
}

/** What is known about the post, above its comments. */
function ContextBox({ context, postId }: { context: CommentContext; postId: string }) {
  const t = useT();
  return (
    <section aria-label={t("Context")} className="mb-6 rounded-2xl bg-surface p-3" data-comments-context>
      <p className="flex flex-wrap items-center gap-2">
        <StatusLabel status={context.status} stance={context.stance} />
        <span className="text-sm">{context.meaning}</span>
      </p>
      {context.decision ? (
        <p className="mt-2 text-sm">
          <span className="font-semibold">{context.decision.by}, {context.decision.as}:</span> “{context.decision.note}”
          {context.decision.sources ? ` (${context.decision.sources === 1 ? "1 source" : `${context.decision.sources} sources`})` : ""}
        </p>
      ) : null}
      <p className="mt-2 text-sm">
        <Link href={`/post/${postId}#context`} className="link">{context.claims ? (context.claims === 1 ? t("Its claim, sources and witnesses") : t("Its {count} claims, sources and witnesses", { count: context.claims })) : t("Sources and witnesses")}</Link>
      </p>
    </section>
  );
}

/**
 * One comment and, folded under "View N replies" until opened, everything said in answer to it. `posted`: the comment
 * the person has just written here; an answer of theirs opens the fold, so what they wrote is there to see.
 */
function Thread({ thread, postId, signedIn, onAnswer, pinned, onPin, posted }: { thread: ReturnType<typeof threadsOf>[number]; postId: string; signedIn: boolean; onAnswer: (comment: Comment) => void; pinned: boolean; onPin?: () => void; posted: string | null }) {
  const t = useT();
  const [opened, setOpen] = useState(false);
  const open = opened || thread.answers.some((one) => one.comment.id === posted);
  const count = thread.answers.length;
  return (
    <>
      <OneComment comment={thread.comment} to={null} postId={postId} signedIn={signedIn} onAnswer={onAnswer} pinned={pinned} onPin={onPin} />
      {count ? (
        open ? (
          <ol className="mt-3 space-y-3 border-l-2 border-rule pl-3">
            {thread.answers.map((one) => (
              <li key={one.comment.id}>
                <OneComment comment={one.comment} to={one.to} postId={postId} signedIn={signedIn} onAnswer={onAnswer} />
              </li>
            ))}
          </ol>
        ) : (
          <button type="button" className="mt-1 flex min-h-9 items-center gap-2 text-sm font-semibold text-ink-soft hover:text-ink" onClick={() => setOpen(true)} aria-expanded={false}>
            <span className="h-px w-6 bg-rule-strong" aria-hidden="true" />
            {count === 1 ? t("View 1 reply") : t("View {count} replies", { count })}
          </button>
        )
      ) : null}
    </>
  );
}

type PanelProps = { postId: string; signedIn: boolean; onClose: () => void; onCount?: (postId: string, total: number) => void };

/**
 * The comments on a post: read, written, answered, liked. `onCount` is told how many there are, each time they are
 * read. (Shown two ways, below: over the clip on a phone, beside it on a wide screen.)
 */
function Comments({ postId, signedIn, onClose, onCount }: PanelProps) {
  const t = useT();
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  /** What is being sent, with the identifier it goes under: sent again after a lost answer, it is published once. */
  const draft = useRef<{ id: string; body: string } | null>(null);
  const [list, setList] = useState<CommentList | null>(null);
  const [failed, setFailed] = useState(false);
  const [words, setWords] = useState("");
  const mention = useMentions(words, setWords, { above: true });   // (suggestions after an "@", over the box at the foot)
  const [answering, setAnswering] = useState<Comment | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The comment just written here (its thread is opened to show it). */
  const [posted, setPosted] = useState<string | null>(null);
  const viewer = useViewer();
  // (comments written here with no connection, waiting in the outbox: shown under the others with a clock until sent)
  const outbox = useOutbox();
  const waitingHere = (outbox ?? []).filter((item) => item.kind === "post" && item.state !== "sent" && (item.post?.parentId === postId || Boolean(list?.comments.some((comment) => comment.id === item.post?.parentId))));

  const show = useCallback(
    (got: CommentList | null) => {
      setFailed(got === null);
      if (!got) return;
      setList(got);
      onCount?.(postId, got.total);
    },
    [postId, onCount],
  );
  useEffect(() => {
    let live = true;
    void commentsOf(postId).then((got) => {
      if (live) show(got);
    });
    return () => {
      live = false;
    };
  }, [postId, show]);

  const rethought = useRef<string | null>(null);
  async function send(event: FormEvent) {
    event.preventDefault();
    const body = words.trim();
    if (!body || sending) return;
    // (a moment first, once, if it might hurt or only says "wrong": lib/posts/rethink.ts. It can be posted all the same.)
    const asked = rethinkFor(body);
    if (asked && rethought.current !== body) {
      rethought.current = body;
      setProblem(`${asked} Press Post again to post it as it is.`);
      return;
    }
    setSending(true);
    setProblem(null);
    const going = draft.current?.body === body ? draft.current : { id: newClientId(), body };
    draft.current = going;
    // (no connection: the comment waits in the outbox under the same identifier, with when it was written, and goes when
    // there is one, published once: lib/outbox)
    if (navigator.onLine === false && viewer) {
      try {
        await putItem({ id: going.id, owner: viewer.id, kind: "post", createdAt: Date.now(), post: { type: REPLY_TYPE, body, parentId: answering?.id ?? postId, mediaIds: [], links: [], claims: [], writtenAt: new Date().toISOString() }, draft: null, files: [], state: "waiting", problem: null, attempts: 0, nextTryAt: 0, postUrl: null, title: null, sentAt: null });
        draft.current = null;
        setWords("");
        setAnswering(null);
        kickOutbox();
      } catch {
        setProblem(t("There is no connection, and the comment could not be kept on this phone."));
      }
      setSending(false);
      return;
    }
    try {
      const answer = await fetch("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // (a comment is a reply: to the clip, or to the comment being answered)
        body: JSON.stringify({ clientId: going.id, post: { type: REPLY_TYPE, body, parentId: answering?.id ?? postId, mediaIds: [], links: [], claims: [] } }),
      });
      if (answer.status === 401) return router.push(SIGN_IN);
      const said = (await answer.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!answer.ok || !said?.id) throw new Error(said?.error ?? "");
      draft.current = null;
      setWords("");
      setAnswering(null);
      const id = said.id;
      setPosted(id);
      show(await commentsOf(postId));
      requestAnimationFrame(() => root.current?.querySelector(`[data-comment="${id}"]`)?.scrollIntoView({ block: "nearest" }));
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : t("That could not be posted. Check your connection and try again."));
    } finally {
      setSending(false);
    }
  }

  function answer(comment: Comment) {
    if (!signedIn) return router.push(SIGN_IN);
    setAnswering(comment);
    box.current?.focus();
  }

  /** The reporter pins a comment over the others, or unpins it. */
  async function pin(commentId: string | null) {
    try {
      const answer = await fetch(`/api/posts/${encodeURIComponent(postId)}/pin-comment`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ commentId }) });
      if (!answer.ok) throw new Error(((await answer.json().catch(() => null)) as { error?: string } | null)?.error ?? "");
      setList((now) => (now ? { ...now, pinnedId: commentId } : now));
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : t("That could not be pinned. Please try again."));
    }
  }

  /** A quick emoji, put in the box where the cursor is. */
  function addEmoji(emoji: string) {
    const field = box.current;
    const at = field?.selectionStart ?? words.length;
    setWords((now) => `${now.slice(0, at)}${emoji}${now.slice(at)}`);
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(at + emoji.length, at + emoji.length);
    });
  }

  // (the pinned comment first, the rest in the order they were written)
  const threads = list ? threadsOf(list.comments, postId).sort((one, other) => Number(other.comment.id === list.pinnedId) - Number(one.comment.id === list.pinnedId)) : [];
  return (
    <div ref={root} className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-2">
        <h2 id="comments-title" className="headline text-xl">{t("Comments")}{list?.total ? ` (${list.total})` : ""}</h2>
        <button type="button" className="button button-small button-quiet" onClick={onClose}>{t("Close")}</button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {list ? <ContextBox context={list.context} postId={postId} /> : null}
        {list === null ? (
          failed ? (
            <p role="alert" className="error">
              {t("The comments could not be read.")} <button type="button" className="button button-small button-quiet" onClick={() => void commentsOf(postId).then(show)}>{t("Try again")}</button>
            </p>
          ) : (
            <p className="text-ink-soft">{t("Reading…")}</p>
          )
        ) : threads.length === 0 ? (
          <p className="text-ink-soft">{t("No comments yet. Add the first below.")}</p>
        ) : (
          <ol className="space-y-6">
            {threads.map((thread) => {
              const pinned = thread.comment.id === list?.pinnedId;
              return (
                <li key={thread.comment.id}>
                  <Thread
                    thread={thread}
                    postId={postId}
                    signedIn={signedIn}
                    onAnswer={answer}
                    pinned={pinned}
                    onPin={list?.mine && !thread.comment.gone ? () => void pin(pinned ? null : thread.comment.id) : undefined}
                    posted={posted}
                  />
                </li>
              );
            })}
          </ol>
        )}
        {list?.more ? (
          <p className="hint mt-6">
            {t("These are the first {count}.", { count: COMMENTS_SHOWN })} <Link href={`/post/${postId}`} className="link">{t("Read the whole discussion")}</Link>
          </p>
        ) : null}
      </div>

      {signedIn ? (
        <>
        {waitingHere.length ? (
          <ul className="border-t border-rule px-3 py-2 text-sm" aria-label={t("Your comments waiting to send")} data-waiting-comments>
            {waitingHere.map((item) => (
              <li key={item.id} className="flex items-start gap-2 py-1">
                <StatusIcon status={item.state === "needs-you" ? "failed" : "waiting"} className="mt-1 h-4 w-4" />
                <span className="min-w-0 flex-1">
                  {String(item.post?.body ?? "")}
                  <span className={`block text-xs ${item.state === "needs-you" ? "text-[color:var(--danger)]" : "text-ink-soft"}`}>
                    {item.state === "needs-you" ? <>{item.problem ?? t("Not sent.")} <Link href="/outbox" className="font-semibold underline">{t("Tap to retry")}</Link></> : t("Waiting to send")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <form className="border-t border-rule p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" onSubmit={(event) => void send(event)} data-acts>
          {answering ? (
            <p className="mb-2 flex items-center justify-between gap-3 text-sm text-ink-soft">
              <span>{t("Replying to {name}", { name: nameOf(answering.author) })}</span>
              <button type="button" className="button button-small button-quiet" onClick={() => setAnswering(null)}>{t("Cancel")}</button>
            </p>
          ) : null}
          <div className="mb-2 flex items-center gap-1" role="group" aria-label={t("Quick emoji")}>
            {QUICK.map((emoji) => (
              <button key={emoji} type="button" className="flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-surface" onClick={() => addEmoji(emoji)} aria-label={t("Add {emoji}", { emoji })}>
                {emoji}
              </button>
            ))}
            {/* (an answer with pictures or a video: a reply in the editor, to the comment being answered or the post) */}
            <Link href={`/new?replyTo=${encodeURIComponent(answering?.id ?? postId)}`} className="ml-auto flex h-9 items-center gap-2 rounded-full px-2 text-sm font-semibold text-ink-soft hover:bg-surface hover:text-ink" title={t("Answer with footage")}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8.5h2.8l1.7-2.5h7l1.7 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z" /><circle cx="12" cy="13.5" r="3.3" /></svg>
              {t("Footage")}
            </Link>
          </div>
          {/* (the spec: "The people in this video are real. Please comment with care.") */}
          {list?.context?.sensitive ? <p className="mb-2 text-sm text-ink-soft" data-care>{t("The people in this are real. Please comment with care.")}</p> : null}
          <div className="relative flex items-end gap-2">
            <label htmlFor="comment-box" className="sr-only">{t("Your comment")}</label>
            <textarea id="comment-box" ref={box} className="field min-w-0 flex-1" rows={2} maxLength={COMMENT_MAX} placeholder={t("Add a comment")} value={words} {...mention.field} />
            {mention.list}
            <button type="submit" className="button button-primary" disabled={sending || !words.trim()}>{sending ? t("Posting…") : t("Post")}</button>
          </div>
          {problem ? <p role="alert" className="error mt-2">{problem}</p> : null}
        </form>
        </>
      ) : (
        <p className="border-t border-rule p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-sm" data-acts>
          <Link href={SIGN_IN} className="link">{t("Sign in")}</Link> {t("to comment.")}
        </p>
      )}
    </div>
  );
}

/** Where the sheet stops: two-thirds of the screen (the video shrinks into the third above it), or all of it. */
export const SHEET_PART = 0.66;
const SHEET_FULL = 0.94;

/** How far the screen's keyboard covers the foot of the screen, in pixels (0 with none): the sheet rises above it. */
function useKeyboard(): number {
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => setCovered(Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)));
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
    };
  }, []);
  return covered;
}

/**
 * The comments in a sheet from the foot of the screen: how a phone shows them. Its handle drags it: up to full height,
 * down to two-thirds, and from there down and away. A tap above it (on the shrunk video) closes it too.
 */
export function CommentsSheet({ postId, signedIn, onClose, onCount }: PanelProps) {
  const t = useT();
  const dialog = useOpened();
  const [full, setFull] = useState(false);
  const [drag, setDrag] = useState<{ from: number; by: number } | null>(null);
  const keyboard = useKeyboard();
  const height = `${(full ? SHEET_FULL : SHEET_PART) * 100}dvh`;

  function letGo() {
    if (!drag) return;
    const moved = drag.by;
    setDrag(null);
    if (moved < -60) setFull(true);
    else if (moved > 80) {
      if (full) setFull(false);
      else dialog.current?.close();
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="comments-title"
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && dialog.current?.close()}
      className="sheet-in m-0 mt-auto max-h-none w-full max-w-none overflow-hidden rounded-t-2xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-transparent"
      style={{ height, bottom: keyboard, transform: drag && drag.by > 0 ? `translateY(${drag.by}px)` : undefined, transition: drag ? "none" : "height 220ms ease, transform 220ms ease" }}
      data-sheet={full ? "full" : "part"}
    >
      {/* (the handle: a finger on it drags the sheet; a tap on it goes between the two heights) */}
      <div
        className="flex h-6 cursor-grab touch-none items-center justify-center"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          setDrag({ from: event.clientY, by: 0 });
        }}
        onPointerMove={(event) => drag && setDrag({ from: drag.from, by: event.clientY - drag.from })}
        onPointerUp={() => (drag && Math.abs(drag.by) < 6 ? (setDrag(null), setFull((now) => !now)) : letGo())}
        onPointerCancel={() => setDrag(null)}
        role="button"
        tabIndex={0}
        aria-label={full ? t("Make the comments smaller") : t("Show the comments full height")}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setFull((now) => !now);
          }
        }}
      >
        <span className="h-1.5 w-10 rounded-full bg-rule-strong" aria-hidden="true" />
      </div>
      <div className="h-[calc(100%-1.5rem)]">
        <Comments postId={postId} signedIn={signedIn} onClose={() => dialog.current?.close()} onCount={onCount} />
      </div>
    </dialog>
  );
}

/**
 * The comments beside the clip, in a column of their own: how a wide screen shows them. The clip moves over to make
 * room, nothing is covered, and the column follows the feed: scroll to the next clip and its comments are here.
 */
export function ClipCommentsBeside({ postId, signedIn, onClose, onCount, height }: PanelProps & { height: string }) {
  return (
    // (over the screen's own bar, which runs the width of the screen: its Close is never under the feeds' names)
    <aside aria-labelledby="comments-title" data-comments-beside className="panel-in relative z-40 w-[24rem] shrink-0 overflow-hidden rounded-xl border border-rule bg-paper text-ink" style={{ height }}>
      {/* (keyed by the clip: another clip's comments start afresh, with nothing half-written carried over) */}
      <Comments key={postId} postId={postId} signedIn={signedIn} onClose={onClose} onCount={onCount} />
    </aside>
  );
}

/** Reporting a clip: the same form, the same five rules, as on its own page. */
export function ClipReport({ postId, onClose }: { postId: string; onClose: () => void }) {
  const t = useT();
  const dialog = useOpened();
  return (
    <dialog
      ref={dialog}
      aria-labelledby="report-title"
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && dialog.current?.close()}
      className="m-auto mb-0 w-full max-w-md rounded-t-2xl bg-raised p-0 text-ink shadow-2xl backdrop:bg-black/60 sm:mb-auto sm:rounded-2xl"
    >
      {/* (the padding is inside: a tap on the dialog itself is a tap beside it, which closes it) */}
      <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <h2 id="report-title" className="headline text-xl">{t("Report this clip")}</h2>
          <button type="button" className="button button-small button-quiet" onClick={() => dialog.current?.close()}>{t("Close")}</button>
        </div>
        <div className="mt-3">
          <ReportForm postId={postId} returnTo="/clips" />
        </div>
      </div>
    </dialog>
  );
}
