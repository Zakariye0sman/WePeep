"use client";

// What opens beside a clip in the feed: its comments, and the form for reporting it. On a phone the comments are a
// panel that comes in from the side of the screen, over the clip; on a wide screen they are a column beside it.
//
// The comments are the clip's replies (lib/posts/comments.ts): the same discussion that is on its own page, in the order
// it was written. Here they can be read, written, answered and liked, one's own as well as other people's. Anyone may
// read them; writing and liking are the app's (the website is for looking around: components/shell/app-only.tsx).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { InlineAvatar } from "@/components/people/avatar";
import { useMentions } from "@/components/posts/mentions";
import { ReportForm } from "@/components/posts/report-form";
import { COMMENT_MAX, COMMENTS_SHOWN, nameOf, threadsOf, type Comment, type CommentList } from "@/lib/posts/comments-rules";
import { timeAgo } from "@/lib/site/format";
import { newClientId } from "@/lib/outbox/logic";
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

function OneComment({ comment, to, postId, signedIn, onAnswer }: { comment: Comment; to: string | null; postId: string; signedIn: boolean; onAnswer: (comment: Comment) => void }) {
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
    <div data-comment={comment.id}>
      <p className="text-sm text-ink-soft">
        {comment.author.username ? <Link href={`/u/${comment.author.username}`} className="font-semibold text-ink hover:underline"><InlineAvatar person={comment.author} />{name}</Link> : <span className="font-semibold text-ink"><InlineAvatar person={comment.author} />{name}</span>}
        {" · "}
        {timeAgo(new Date(comment.createdAt))}
        {comment.edited ? " · edited" : ""}
        {to ? ` · replying to ${to}` : ""}
      </p>
      {comment.gone ? (
        <p className="mt-1 text-sm italic text-ink-soft">{comment.gone}</p>
      ) : (
        <>
          <p className="mt-1 whitespace-pre-wrap break-words">{comment.body}</p>
          {comment.challenges ? (
            <p className="mt-1 text-sm">
              <Link href={`/post/${postId}#post-${comment.id}`} className="link">Challenges a claim: see the evidence</Link>
            </p>
          ) : null}
          <p className="mt-1 flex items-center gap-4 text-sm text-ink-soft">
            <button type="button" className="flex min-h-9 items-center gap-1.5 font-semibold aria-pressed:text-brand-ink" onClick={() => void like()} aria-pressed={liked} aria-label={liked ? "Take back your like" : "Like this comment"} data-acts>
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
              </svg>
              {likes || null}
            </button>
            {/* (on the website, where nobody likes anything: how many did) */}
            {likes ? <span className="app:hidden">{likes === 1 ? "1 like" : `${likes} likes`}</span> : null}
            <button type="button" className="min-h-9 font-semibold" onClick={() => onAnswer(comment)} data-acts>Reply</button>
          </p>
        </>
      )}
    </div>
  );
}

type PanelProps = { postId: string; signedIn: boolean; onClose: () => void; onCount: (postId: string, total: number) => void };

/**
 * The comments on a post: read, written, answered, liked. `onCount` is told how many there are, each time they are
 * read. (Shown two ways, below: over the clip on a phone, beside it on a wide screen.)
 */
function Comments({ postId, signedIn, onClose, onCount }: PanelProps) {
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

  const show = useCallback(
    (got: CommentList | null) => {
      setFailed(got === null);
      if (!got) return;
      setList(got);
      onCount(postId, got.total);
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

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = words.trim();
    if (!body || sending) return;
    setSending(true);
    setProblem(null);
    const going = draft.current?.body === body ? draft.current : { id: newClientId(), body };
    draft.current = going;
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
      show(await commentsOf(postId));
      const posted = said.id;
      requestAnimationFrame(() => root.current?.querySelector(`[data-comment="${posted}"]`)?.scrollIntoView({ block: "nearest" }));
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : "That could not be posted. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  function answer(comment: Comment) {
    if (!signedIn) return router.push(SIGN_IN);
    setAnswering(comment);
    box.current?.focus();
  }

  const threads = list ? threadsOf(list.comments, postId) : [];
  return (
    <div ref={root} className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <h2 id="comments-title" className="headline text-xl">Comments{list?.total ? ` (${list.total})` : ""}</h2>
        <button type="button" className="button button-small button-quiet" onClick={onClose}>Close</button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {list === null ? (
          failed ? (
            <p role="alert" className="error">
              The comments could not be read. <button type="button" className="link" onClick={() => void commentsOf(postId).then(show)}>Try again</button>
            </p>
          ) : (
            <p className="text-ink-soft">Reading…</p>
          )
        ) : threads.length === 0 ? (
          <p className="text-ink-soft">No comments yet.</p>
        ) : (
          <ol className="space-y-5">
            {threads.map((thread) => (
              <li key={thread.comment.id}>
                <OneComment comment={thread.comment} to={null} postId={postId} signedIn={signedIn} onAnswer={answer} />
                {thread.answers.length ? (
                  <ol className="mt-3 space-y-3 border-l-2 border-rule pl-3">
                    {thread.answers.map((one) => (
                      <li key={one.comment.id}>
                        <OneComment comment={one.comment} to={one.to} postId={postId} signedIn={signedIn} onAnswer={answer} />
                      </li>
                    ))}
                  </ol>
                ) : null}
              </li>
            ))}
          </ol>
        )}
        {list?.more ? (
          <p className="hint mt-5">
            These are the first {COMMENTS_SHOWN}. <Link href={`/post/${postId}`} className="link">Read the whole discussion</Link>
          </p>
        ) : null}
      </div>

      {signedIn ? (
        <form className="border-t border-rule p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" onSubmit={(event) => void send(event)} data-acts>
          {answering ? (
            <p className="mb-2 flex items-center justify-between gap-3 text-sm text-ink-soft">
              <span>Replying to {nameOf(answering.author)}</span>
              <button type="button" className="link" onClick={() => setAnswering(null)}>Cancel</button>
            </p>
          ) : null}
          <div className="relative flex items-end gap-2">
            <label htmlFor="comment-box" className="sr-only">Your comment</label>
            <textarea id="comment-box" ref={box} className="field min-w-0 flex-1" rows={2} maxLength={COMMENT_MAX} placeholder="Add a comment" value={words} {...mention.field} />
            {mention.list}
            <button type="submit" className="button button-primary" disabled={sending || !words.trim()}>{sending ? "Posting…" : "Post"}</button>
          </div>
          {problem ? <p role="alert" className="error mt-2">{problem}</p> : null}
        </form>
      ) : (
        <p className="border-t border-rule p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-sm" data-acts>
          <Link href={SIGN_IN} className="link">Sign in</Link> to comment.
        </p>
      )}
    </div>
  );
}

/** The comments over the clip, in a panel that comes in from the side: how a phone shows them. */
export function ClipComments({ postId, signedIn, onClose, onCount }: PanelProps) {
  const dialog = useOpened();
  return (
    <dialog
      ref={dialog}
      aria-labelledby="comments-title"
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && dialog.current?.close()}
      className="panel-in m-0 ml-auto h-dvh max-h-none w-[88%] max-w-md border-l border-rule bg-paper p-0 text-ink backdrop:bg-black/50"
    >
      <Comments postId={postId} signedIn={signedIn} onClose={() => dialog.current?.close()} onCount={onCount} />
    </dialog>
  );
}

/**
 * The comments beside the clip, in a column of their own: how a wide screen shows them. The clip moves over to make
 * room, nothing is covered, and the column follows the feed: scroll to the next clip and its comments are here.
 */
export function ClipCommentsBeside({ postId, signedIn, onClose, onCount, height }: PanelProps & { height: string }) {
  return (
    <aside aria-labelledby="comments-title" data-comments-beside className="panel-in w-[24rem] shrink-0 overflow-hidden rounded-xl border border-rule bg-paper text-ink" style={{ height }}>
      {/* (keyed by the clip: another clip's comments start afresh, with nothing half-written carried over) */}
      <Comments key={postId} postId={postId} signedIn={signedIn} onClose={onClose} onCount={onCount} />
    </aside>
  );
}

/** Reporting a clip: the same form, the same four rules, as on its own page. */
export function ClipReport({ postId, onClose, kind }: { postId: string; onClose: () => void; kind?: string }) {
  const dialog = useOpened();
  return (
    <dialog
      ref={dialog}
      aria-labelledby="report-title"
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && dialog.current?.close()}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] max-w-none rounded-xl border border-rule bg-raised p-0 text-ink backdrop:bg-black/50"
    >
      {/* (the padding is inside: a tap on the dialog itself is a tap beside it, which closes it) */}
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <h2 id="report-title" className="headline text-xl">Report this clip</h2>
          <button type="button" className="button button-small button-quiet" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <div className="mt-3">
          <ReportForm postId={postId} returnTo="/clips" kind={kind} />
        </div>
      </div>
    </dialog>
  );
}
