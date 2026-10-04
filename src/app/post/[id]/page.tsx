// One post: what was reported, each claim with its badge on the sentence itself, the evidence for and against every
// claim, the Breakdown, and the discussion.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { deletePostAction, flagAction, likeAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { SignInOrGetApp } from "@/components/app-only";
import { BreakdownOpener } from "@/components/breakdown-opener";
import { ClaimPanel } from "@/components/claim-panel";
import { ClaimText } from "@/components/claim-text";
import { Byline, Times } from "@/components/post-card";
import { db } from "@/lib/db";
import { dayOnly, excerpt, fullDate, plural, POST_TYPE_LABEL, timeAgo } from "@/lib/format";
import { asProvenance, describeProvenance } from "@/lib/media/credentials";
import { REMOVAL_LABEL, REMOVAL_REASONS, type RemovalReason } from "@/lib/moderation";
import { getPost, viewerMarks, type FullPost } from "@/lib/posts/queries";
import { getViewer } from "@/lib/session";
import { hostOf } from "@/lib/text";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/post/[id]">): Promise<Metadata> {
  const { id } = await params;
  const found = await getPost(id);
  if (!found || found.post.removedAt) return { title: "Post" };
  return { title: found.post.headline || excerpt(found.post.body, 70), description: excerpt(found.post.body, 160) };
}

type Revision = { id: string; headline: string | null; body: string; replacedAt: Date };

/** "Edited" and, for anyone who wants to see, every earlier wording. */
function Edited({ post, revisions, now }: { post: FullPost; revisions: Revision[]; now: Date }) {
  if (!post.editedAt) return null;
  return (
    <details className="mt-1 text-sm text-ink-soft">
      <summary className="cursor-pointer">
        Edited <time dateTime={post.editedAt.toISOString()} title={fullDate(post.editedAt)}>{timeAgo(post.editedAt, now)}</time> · see what it said before
      </summary>
      <ol className="mt-2 space-y-3">
        {revisions.map((revision) => (
          <li key={revision.id} className="rounded-lg border border-rule p-3 text-ink">
            <p className="text-xs text-ink-soft">Until {fullDate(revision.replacedAt)}</p>
            {revision.headline ? <p className="headline mt-1">{revision.headline}</p> : null}
            <p className="mt-1 whitespace-pre-wrap">{revision.body}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** For the person who wrote it: change it, or delete it. */
function OwnerTools({ post }: { post: FullPost }) {
  return (
    <>
      <Link href={`/post/${post.id}/edit`} className="button button-small">Edit</Link>
      <details className="relative">
        <summary className="button button-small button-quiet list-none">Delete</summary>
        <div className="mt-2 w-full max-w-sm rounded-lg border border-rule bg-raised p-3 text-sm sm:absolute sm:left-0 sm:z-10 sm:w-80 sm:shadow-lg">
          <p>
            Delete this {post.parentId ? "reply" : "post"} for good? Its words, claims, files and links go. If people have replied, their replies stay, under a note that you deleted it.
          </p>
          <form action={deletePostAction} className="mt-2">
            <input type="hidden" name="postId" value={post.id} />
            <button type="submit" className="button button-small">Delete it</button>
          </form>
        </div>
      </details>
    </>
  );
}

function Removed({ post }: { post: FullPost }) {
  if (!post.removalReason && post.removedById === post.authorId) {
    return (
      <div className="card p-4">
        <p className="font-semibold">Deleted by its author.</p>
        <p className="mt-1 text-sm text-ink-soft">The replies below were written in answer to it.</p>
      </div>
    );
  }
  return (
    <div className="card p-4">
      <p className="font-semibold">This post was removed.</p>
      <p className="mt-1 text-sm">
        Reason: {post.removalReason ? REMOVAL_LABEL[post.removalReason as RemovalReason] : "not recorded"}.{post.removalNote ? ` ${post.removalNote}` : ""}
      </p>
      <p className="mt-1 text-sm text-ink-soft">
        Posts are removed only for the four reasons on the <Link href="/rules" className="link">rules page</Link>, never for the view they take.
      </p>
    </div>
  );
}

const CREDENTIALS_TONE = { good: "text-brand-ink", warn: "text-ink", bad: "text-danger" } as const;

/** What the file's own Content Credentials said when it arrived, and whether the copy shown carries Prosophic's. */
function Credentials({ file }: { file: FullPost["media"][number] }) {
  const read = asProvenance(file.provenance);
  const said = read ? describeProvenance(read) : null;
  if (!said && !file.signedBySite) return null;
  return (
    <div className="mt-2 border-l-2 border-rule-strong pl-3 text-sm" data-credentials={read?.state ?? "none"}>
      {said ? (
        <p>
          <strong className={`font-semibold ${CREDENTIALS_TONE[said.tone]}`}>{said.headline}.</strong> <span className="text-ink-soft">{said.detail}</span>
        </p>
      ) : null}
      {file.signedBySite ? (
        <p className="text-ink-soft">
          This copy is signed by Prosophic, so anyone who has it can check that it has not been changed since it was published here.{" "}
          <Link href="/how-it-works#credentials" className="link">What Content Credentials are</Link>
        </p>
      ) : null}
    </div>
  );
}

function Media({ post }: { post: FullPost }) {
  if (post.media.length === 0) return null;
  return (
    <div className="mt-4 space-y-4">
      {post.media.map((file) => (
        <figure key={file.id}>
          {file.kind === "IMAGE" ? (
            // eslint-disable-next-line @next/next/no-img-element -- an uploaded file served by this site, already stripped of metadata
            <img src={`/media/${file.id}`} alt={file.altText ?? ""} width={file.width ?? undefined} height={file.height ?? undefined} className="h-auto max-h-[70vh] w-auto max-w-full rounded-lg border border-rule" />
          ) : file.kind === "VIDEO" ? (
            <video src={`/media/${file.id}`} controls preload="metadata" className="max-h-[70vh] w-full rounded-lg border border-rule bg-black" aria-label={file.altText ?? "Video"} />
          ) : (
            <a href={`/media/${file.id}`} className="button">Open the document (PDF)</a>
          )}
          <figcaption className="mt-1 text-sm text-ink-soft">
            {file.altText ? `${file.altText} ` : ""}
            {file.capturedAt ? `Taken ${dayOnly(file.capturedAt)}, according to the file. ` : ""}
            {file.faceBlurApplied ? "Faces were blurred by the reporter. " : ""}
            Location and device details were removed from this file before it was published.
          </figcaption>
          <Credentials file={file} />
        </figure>
      ))}
    </div>
  );
}

function Claims({ post, viewer, helped, returnTo }: { post: FullPost; viewer: { id: string } | null; helped: ReadonlySet<string>; returnTo: string }) {
  return (
    <div className="space-y-3">
      {post.claims.map((claim, index) => (
        <ClaimPanel key={claim.id} claim={claim} number={index + 1} postId={post.id} viewer={viewer} helped={helped} returnTo={returnTo} />
      ))}
    </div>
  );
}

function Reply({ post, children, now, viewer, helped, returnTo, revisions }: { post: FullPost; children: React.ReactNode; now: Date; viewer: { id: string } | null; helped: ReadonlySet<string>; returnTo: string; revisions: Revision[] }) {
  return (
    <li id={`post-${post.id}`} className="scroll-mt-20">
      <article className="rounded-lg border border-rule bg-surface p-4">
        <p className="text-sm text-ink-soft">
          <Byline author={post.author} /> · <Times createdAt={post.createdAt} eventAt={null} now={now} />
        </p>
        {post.removedAt ? (
          <div className="mt-2"><Removed post={post} /></div>
        ) : (
          <>
            {post.challengesClaim ? (
              <p className="mt-2 rounded-lg border border-rule-strong bg-raised p-2 text-sm">
                Challenges the claim: <a href={`#claim-${post.challengesClaim.id}`} className="link">“{excerpt(post.challengesClaim.text, 140)}”</a>
              </p>
            ) : null}
            <div className="mt-2"><ClaimText body={post.body} claims={post.claims} /></div>
            <Edited post={post} revisions={revisions} now={now} />
            {post.claims.length ? (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold">{plural(post.claims.length, "claim")} in this reply, with evidence</summary>
                <div className="mt-2"><Claims post={post} viewer={viewer} helped={helped} returnTo={returnTo} /></div>
              </details>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2" data-acts>
              <Link href={`/new?replyTo=${post.id}`} className="button button-small">Reply</Link>
              {viewer?.id === post.authorId ? <OwnerTools post={post} /> : null}
            </div>
          </>
        )}
      </article>
      {children}
    </li>
  );
}

export default async function PostPage({ params }: PageProps<"/post/[id]">) {
  const { id } = await params;
  const found = await getPost(id);
  if (!found) notFound();
  const { post, replies, root } = found;
  const viewer = await getViewer();
  const now = new Date();
  const returnTo = `/post/${post.id}`;
  const marks = await viewerMarks(viewer?.id ?? null, [post, ...replies]);
  // every earlier wording of anything in the thread that was edited
  const edited = [post, ...replies].filter((item) => item.editedAt).map((item) => item.id);
  const revisionRows = edited.length ? await db.postRevision.findMany({ where: { postId: { in: edited } }, orderBy: { replacedAt: "desc" }, select: { id: true, postId: true, headline: true, body: true, replacedAt: true } }) : [];
  const revisionsOf = (id: string) => revisionRows.filter((row) => row.postId === id);

  // the thread as a tree: each reply under the post it answers
  const childrenOf = new Map<string, FullPost[]>();
  for (const reply of replies) {
    const siblings = childrenOf.get(reply.parentId ?? post.id) ?? [];
    siblings.push(reply);
    childrenOf.set(reply.parentId ?? post.id, siblings);
  }
  const thread = (parentId: string, depth: number): React.ReactNode => {
    const children = childrenOf.get(parentId);
    if (!children?.length) return null;
    return (
      <ol className={`mt-3 space-y-3 ${depth > 0 && depth < 4 ? "border-l-2 border-rule pl-3 sm:pl-5" : ""}`}>
        {children.map((reply) => (
          <Reply key={reply.id} post={reply} now={now} viewer={viewer} helped={marks.helpful} returnTo={returnTo} revisions={revisionsOf(reply.id)}>
            {thread(reply.id, depth + 1)}
          </Reply>
        ))}
      </ol>
    );
  };

  return (
    <div className="max-w-3xl">
      <BreakdownOpener />
      {root ? (
        <p className="mb-3 text-sm">
          <Link href={`/post/${root.id}`} className="link">← In reply to: {root.headline || excerpt(root.body, 80)}</Link>
        </p>
      ) : null}

      <article>
        <p className="kicker flex flex-wrap gap-x-2">
          <span>{POST_TYPE_LABEL[post.type]}</span>
          {post.location ? <Link href={`/local/${post.location.slug}`} className="hover:text-ink hover:underline">{post.location.name}</Link> : null}
          {post.topic ? <Link href={`/debate?topic=${post.topic.slug}`} className="hover:text-ink hover:underline">{post.topic.name}</Link> : null}
        </p>
        {post.removedAt ? (
          <div className="mt-3"><Removed post={post} /></div>
        ) : (
          <>
            {post.headline ? <h1 className="headline mt-2 text-3xl sm:text-4xl">{post.headline}</h1> : <h1 className="sr-only">{excerpt(post.body, 80)}</h1>}
            <p className="mt-3 text-sm text-ink-soft">
              <Byline author={post.author} /> · <Times createdAt={post.createdAt} eventAt={post.eventAt} now={now} />
            </p>
            <Edited post={post} revisions={revisionsOf(post.id)} now={now} />
            {post.preciseLocationOptIn && post.preciseLatitude !== null && post.preciseLongitude !== null ? (
              <p className="mt-1 text-sm text-ink-soft">
                The reporter chose to share where this was: {post.preciseLatitude.toFixed(4)}, {post.preciseLongitude.toFixed(4)}.
              </p>
            ) : null}
            {post.challengesClaim ? (
              <p className="mt-3 rounded-lg border border-rule-strong bg-raised p-2 text-sm">
                Challenges the claim: <Link href={`/post/${post.challengesClaim.postId}#claim-${post.challengesClaim.id}`} className="link">“{excerpt(post.challengesClaim.text, 140)}”</Link>
              </p>
            ) : null}
            <Media post={post} />
            <div className="mt-4"><ClaimText body={post.body} claims={post.claims} /></div>
            {post.claims.length ? <p className="hint mt-2">Underlined sentences are claims. Tap one to see its evidence and why it is rated the way it is.</p> : null}

            {post.links.length ? (
              <div className="mt-4">
                <h2 className="kicker">Links given by the author</h2>
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {post.links.map((link) => (
                    <li key={link.id}>
                      <a href={link.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="link">{link.title || hostOf(link.url) || link.url}</a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* (what a person does with a post: in the app only. The website shows the post, and how many liked it.) */}
            {post._count.votes ? <p className="mt-5 text-sm text-ink-soft app:hidden">{plural(post._count.votes, "like")}</p> : null}
            <div className="mt-5 flex flex-wrap items-center gap-2 border-y border-rule py-3" data-acts>
              <form action={likeAction}>
                <input type="hidden" name="postId" value={post.id} />
                <input type="hidden" name="returnTo" value={returnTo} />
                <button type="submit" className="button button-small" aria-pressed={marks.liked.has(post.id)} title="Likes are shown but never change where a post appears">
                  Like · {post._count.votes}
                </button>
              </form>
              <Link href={`/new?replyTo=${post.id}`} className="button button-small">Reply</Link>
              <Link href={`/messages/new?post=${post.id}`} className="button button-small">Send to someone</Link>
              {viewer?.id === post.authorId ? <OwnerTools post={post} /> : null}
              <details className="relative">
                <summary className="button button-small button-quiet list-none">Report this post</summary>
                <div className="mt-2 w-full max-w-md rounded-lg border border-rule bg-raised p-3 sm:absolute sm:left-0 sm:z-10 sm:w-96 sm:shadow-lg">
                  {viewer ? (
                    <ActionForm action={flagAction} submitLabel="Report" submitClassName="button button-small">
                      <input type="hidden" name="postId" value={post.id} />
                      <input type="hidden" name="returnTo" value={returnTo} />
                      <label htmlFor="flag-kind" className="label">Which rule does it break?</label>
                      <select id="flag-kind" name="kind" className="field">
                        {REMOVAL_REASONS.map((reason) => (
                          <option key={reason} value={reason}>{REMOVAL_LABEL[reason]}</option>
                        ))}
                      </select>
                      <label htmlFor="flag-reason" className="label mt-3">What should a moderator know?</label>
                      <textarea id="flag-reason" name="reason" required minLength={10} maxLength={1000} rows={3} className="field" />
                      <p className="hint mt-1">
                        These four are the only reasons a post is removed. If you think a claim is false, challenge it with evidence instead. <Link href="/rules" className="link">Rules</Link>
                      </p>
                    </ActionForm>
                  ) : (
                    <p className="text-sm"><SignInOrGetApp returnTo={returnTo} /> to report a post.</p>
                  )}
                </div>
              </details>
            </div>
          </>
        )}
      </article>

      {!post.removedAt && post.claims.length ? (
        <section aria-labelledby="claims-title" className="mt-8">
          <h2 id="claims-title" className="headline text-2xl">Claims and evidence</h2>
          <div className="mt-3"><Claims post={post} viewer={viewer} helped={marks.helpful} returnTo={returnTo} /></div>
        </section>
      ) : null}

      <section aria-labelledby="discussion-title" className="mt-8">
        <h2 id="discussion-title" className="headline text-2xl">Discussion ({replies.filter((reply) => !reply.removedAt).length})</h2>
        <p className="hint mt-1">Replies are shown in the order they were written. A reply can challenge one claim with evidence.</p>
        {replies.length ? thread(post.id, 0) : <p className="mt-3 text-ink-soft">No replies yet.</p>}
      </section>
    </div>
  );
}
