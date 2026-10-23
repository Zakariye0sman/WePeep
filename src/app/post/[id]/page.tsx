// One post: what was reported, each claim with its badge on the sentence itself, the evidence for and against every
// claim, the Breakdown, and the discussion.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { aiMadeAction, deletePostAction, likeAction, pinAction, sensitiveAction } from "@/app/actions";
import { SignInOrGetApp } from "@/components/shell/app-only";
import { BreakdownOpener } from "@/components/claims/breakdown-opener";
import { ClaimPanel } from "@/components/claims/claim-panel";
import { ClaimText } from "@/components/claims/claim-text";
import { CountView } from "@/components/posts/count-view";
import { SourceLabels } from "@/components/posts/credibility";
import { LinkCard } from "@/components/posts/link-card";
import { TranslatePost } from "@/components/posts/translate-post";
import { PollBlock } from "@/components/posts/poll";
import { Byline, Times } from "@/components/posts/post-card";
import { EventBlock } from "@/components/posts/event-block";
import { QuotedPost } from "@/components/posts/quoted-post";
import { ReportForm } from "@/components/posts/report-form";
import { SensitiveCover } from "@/components/posts/sensitive-cover";
import { SaveButton } from "@/components/posts/save-button";
import { ShareButton } from "@/components/posts/share-button";
import { ViewablePicture } from "@/components/media/viewable-picture";
import { db } from "@/lib/db";
import { madeWithAi } from "@/lib/posts/credibility";
import { dayOnly, excerpt, fullDate, placeWord, plural, postKind, timeAgo, viewsWord } from "@/lib/site/format";
import { asProvenance, describeProvenance } from "@/lib/media/credentials";
import { REMOVAL_LABEL, type RemovalReason } from "@/lib/moderation/removal-reasons";
import { linkOf } from "@/lib/posts/link-rules";
import { editsSentence } from "@/lib/media/picture-edits";
import { videoEditsSentence } from "@/lib/media/video-edits";
import { hasMutedWord, quietFor } from "@/lib/moderation/mutes";
import { getPost, viewerMarks, type FullPost } from "@/lib/posts/queries";
import { partsOf, placeInThread } from "@/lib/posts/threads";
import { getViewer } from "@/lib/accounts/session";
import { shareMeta, siteBase } from "@/lib/site/share";
import { hostOf } from "@/lib/site/text";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/post/[id]">): Promise<Metadata> {
  const { id } = await params;
  const found = await getPost(id);
  if (!found || found.post.removedAt) return { title: "Post" };
  // (its first picture, or what its video shows first, as the small picture the site makes of it)
  // (none for one that may be upsetting: another app would show it uncovered)
  const shown = found.post.sensitive ? null : found.post.media.find((file) => file.kind === "IMAGE" || file.kind === "VIDEO");
  return shareMeta({ title: found.post.headline || excerpt(found.post.body, 70), description: excerpt(found.post.body, 160), picture: shown ? `/media/${shown.id}/small` : null });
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

/** For the person who wrote it: change it, see how it was received (Insights), pin it, or delete it. */
function OwnerTools({ post, pinned = false }: { post: FullPost; pinned?: boolean }) {
  return (
    <>
      <Link href={`/post/${post.id}/edit`} className="button button-small">Edit</Link>
      {post.parentId ? null : <Link href={`/post/${post.id}/insights`} className="button button-small">Insights</Link>}
      {/* (one post of one's own, shown first on one's profile) */}
      {post.parentId ? null : (
        <form action={pinAction}>
          <input type="hidden" name="postId" value={post.id} />
          <input type="hidden" name="pin" value={pinned ? "no" : "yes"} />
          <button type="submit" className="button button-small" aria-pressed={pinned}>{pinned ? "Unpin from your profile" : "Pin to your profile"}</button>
        </form>
      )}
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
  // (a tap on a picture opens it full screen, with the post's other pictures a swipe away; two taps like the post)
  const pictures = post.media.filter((file) => file.kind === "IMAGE").map((file) => ({ id: file.id, altText: file.altText }));
  return (
    <div className="mt-4 space-y-4">
      {post.media.map((file) => (
        <figure key={file.id}>
          {file.kind === "IMAGE" ? (
            <ViewablePicture postId={post.id} pictures={pictures} index={pictures.findIndex((picture) => picture.id === file.id)} width={file.width} height={file.height} />
          ) : file.kind === "VIDEO" ? (
            <video src={`/media/${file.id}`} controls preload="metadata" className="max-h-[70vh] w-full rounded-lg border border-rule bg-black" aria-label={file.altText ?? "Video"} />
          ) : (
            <a href={`/media/${file.id}`} className="button">Open the document (PDF)</a>
          )}
          <figcaption className="mt-1 text-sm text-ink-soft">
            {file.altText ? `${file.altText} ` : ""}
            {file.capturedAt ? `Taken ${dayOnly(file.capturedAt)}, according to the file. ` : ""}
            {file.faceBlurApplied ? "Faces were blurred by the reporter. " : ""}
            {file.edits ? `${file.kind === "VIDEO" ? videoEditsSentence(file.edits.split(","), file) : `${editsSentence(file.edits.split(","))} by the reporter.`} ` : ""}
          </figcaption>
          <Credentials file={file} />
        </figure>
      ))}
      <p className="text-sm text-ink-soft">Location and device details were removed from {post.media.length === 1 ? "this file before it was" : "these files before they were"} published.</p>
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

/**
 * One reply, or one part of the thread (`label`: "2/4"). `muted`: by someone the reader muted, or with a word they
 * muted: folded until asked for. `answers`: the part of the thread an answer at the top of the discussion answers.
 */
function Reply({ post, children, now, viewer, helped, returnTo, revisions, muted = false, label, answers }: { post: FullPost; children: React.ReactNode; now: Date; viewer: { id: string } | null; helped: ReadonlySet<string>; returnTo: string; revisions: Revision[]; muted?: boolean; label?: string; answers?: { id: string; label: string } | null }) {
  const reply = (
      <article className="rounded-lg border border-rule bg-surface p-4">
        <p className="text-sm text-ink-soft">
          {label ? <><strong className="font-semibold text-ink">{label}</strong> · </> : null}
          <Byline author={post.author} picture /> · <Times createdAt={post.createdAt} eventAt={null} now={now} />
        </p>
        {answers ? <p className="mt-1 text-sm"><a href={`#post-${answers.id}`} className="link">Answers {answers.label}</a></p> : null}
        {post.removedAt ? (
          <div className="mt-2"><Removed post={post} /></div>
        ) : (
          <>
            {post.challengesClaim ? (
              <p className="mt-2 rounded-lg border border-rule-strong bg-raised p-2 text-sm">
                Challenges the claim: <a href={`#claim-${post.challengesClaim.id}`} className="link">“{excerpt(post.challengesClaim.text, 140)}”</a>
              </p>
            ) : null}
            {/* (its pictures, videos and documents, as on a post: a reply may have them too) */}
            {post.media.length ? (
              <SensitiveCover sensitive={post.sensitive} className="mt-2">
                <Media post={post} />
              </SensitiveCover>
            ) : null}
            <div className="mt-2"><ClaimText body={post.body} claims={post.claims} /></div>
            <TranslatePost postId={post.id} language={post.language} />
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
  );
  return (
    <li id={`post-${post.id}`} className="scroll-mt-20">
      {muted && !post.removedAt ? (
        <details>
          <summary className="cursor-pointer rounded-lg border border-rule bg-surface p-3 text-sm text-ink-soft">A muted reply: show it</summary>
          <div className="mt-2">{reply}</div>
        </details>
      ) : (
        reply
      )}
      {children}
    </li>
  );
}

export default async function PostPage({ params, searchParams }: PageProps<"/post/[id]">) {
  const { id } = await params;
  const found = await getPost(id);
  if (!found) notFound();
  const { post, replies, root } = found;
  // (a part of a thread is read in its thread, at its place: lib/posts/threads.ts)
  const place = await placeInThread(post);
  if (place) redirect(place);
  const viewer = await getViewer();
  const now = new Date();
  const returnTo = `/post/${post.id}`;
  // (sent here from a post's menu to report it: the form is open already, components/posts/post-menu.tsx)
  // ("False or misleading?" from a post's menu: the same form, on that)
  const asked = (await searchParams).report;
  const reporting = asked === "1" || asked === "misleading";
  const marks = await viewerMarks(viewer?.id ?? null, [post, ...replies]);
  // (a reply by someone the reader muted, or with a word they muted, is folded: lib/moderation/mutes.ts)
  const quiet = await quietFor(viewer?.id);
  const isMuted = (reply: FullPost) => quiet.people.includes(reply.authorId) || hasMutedWord(`${reply.headline ?? ""} ${reply.body}`, quiet.words);
  // (the post its author pinned to their profile: they see Pin or Unpin)
  const pinnedId = viewer?.id === post.authorId ? ((await db.user.findUnique({ where: { id: viewer.id }, select: { pinnedPostId: true } }))?.pinnedPostId ?? null) : null;
  // every earlier wording of anything in the thread that was edited
  const edited = [post, ...replies].filter((item) => item.editedAt).map((item) => item.id);
  const revisionRows = edited.length ? await db.postRevision.findMany({ where: { postId: { in: edited } }, orderBy: { replacedAt: "desc" }, select: { id: true, postId: true, headline: true, body: true, replacedAt: true } }) : [];
  const revisionsOf = (id: string) => revisionRows.filter((row) => row.postId === id);

  // The thread: what its author added to it, in order (lib/posts/threads.ts), numbered while they are up. The rest is
  // the discussion, where an answer to a part of the thread is at the top, saying which part it answers.
  const parts = post.parentId ? [] : partsOf(post, replies);
  const partIds = new Set(parts.map((part) => part.id));
  const standing = parts.filter((part) => !part.removedAt);
  const partLabel = (id: string) => {
    const at = standing.findIndex((part) => part.id === id);
    return at < 0 ? null : `${at + 2}/${standing.length + 1}`;
  };
  const latest = standing.at(-1) ?? post;
  const discussion = replies.filter((reply) => !partIds.has(reply.id));

  // the discussion as a tree: each reply under the reply it answers
  const childrenOf = new Map<string, FullPost[]>();
  for (const reply of discussion) {
    const under = reply.parentId && !partIds.has(reply.parentId) ? reply.parentId : post.id;
    childrenOf.set(under, [...(childrenOf.get(under) ?? []), reply]);
  }
  const tree = (parentId: string, depth: number): React.ReactNode => {
    const children = childrenOf.get(parentId);
    if (!children?.length) return null;
    return (
      <ol className={`mt-3 space-y-3 ${depth > 0 && depth < 4 ? "border-l-2 border-rule pl-3 sm:pl-5" : ""}`}>
        {children.map((reply) => (
          <Reply
            key={reply.id}
            post={reply}
            now={now}
            viewer={viewer}
            helped={marks.helpful}
            returnTo={returnTo}
            revisions={revisionsOf(reply.id)}
            muted={isMuted(reply)}
            answers={reply.parentId && partIds.has(reply.parentId) ? { id: reply.parentId, label: partLabel(reply.parentId) ?? "a deleted part of the thread" } : null}
          >
            {tree(reply.id, depth + 1)}
          </Reply>
        ))}
      </ol>
    );
  };

  return (
    <div className="max-w-3xl">
      <BreakdownOpener />
      {/* (opened: counted for its author's Insights, lib/posts/insights.ts) */}
      {post.removedAt ? null : <CountView postId={post.id} />}
      {root ? (
        <p className="mb-3 text-sm">
          <Link href={`/post/${root.id}`} className="link">← In reply to: {root.headline || excerpt(root.body, 80)}</Link>
        </p>
      ) : null}

      <article>
        <p className="kicker">
          {postKind(post)}
          {post.location ? (
            <>
              {" "}
              {placeWord(post.type)}{" "}
              <Link href={`/discover/${post.location.slug}`} className="hover:text-ink hover:underline">{post.location.name}</Link>
            </>
          ) : null}
        </p>
        {post.removedAt ? (
          <div className="mt-3"><Removed post={post} /></div>
        ) : (
          <>
            {post.headline ? <h1 className="headline mt-2 text-3xl sm:text-4xl">{post.headline}</h1> : <h1 className="sr-only">{excerpt(post.body, 80)}</h1>}
            <p className="mt-3 text-sm text-ink-soft">
              <Byline author={post.author} picture /> · <Times createdAt={post.createdAt} eventAt={post.eventAt} now={now} />
              {post.clip && post.views ? <> · {viewsWord(post.views)}</> : null}
            </p>
            {/* (who reported it, whether its pictures were made with AI: lib/posts/credibility.ts) */}
            <SourceLabels className="mt-2" verifiedAs={post.author.verifiedAs} ai={madeWithAi(post)} />
            {/* (context a moderator added, after it was reported as false or misleading and the report was upheld) */}
            {post.contextNote ? (
              <aside className="mt-3 rounded-lg border-2 border-ink p-3" aria-label="Context" data-context>
                <p className="kicker">Context from Prosophic&apos;s moderators{post.contextAt ? ` · ${fullDate(post.contextAt)}` : ""}</p>
                <p className="mt-1 whitespace-pre-wrap">{post.contextNote}</p>
                <p className="hint mt-1">Added after the post was reported as false or misleading. A post is never taken down for being wrong: its claims carry their evidence, and anyone can challenge one.</p>
              </aside>
            ) : null}
            <Edited post={post} revisions={revisionsOf(post.id)} now={now} />
            {post.preciseLocationOptIn && post.preciseLatitude !== null && post.preciseLongitude !== null ? (
              <p className="mt-1 text-sm text-ink-soft">
                {post.preciseLabel ? <>Where: {post.preciseLabel} (the reporter shared the exact spot).</> : <>The reporter shared the exact spot: it is on the <Link href="/discover" className="link">map</Link>.</>}
              </p>
            ) : null}
            {post.challengesClaim ? (
              <p className="mt-3 rounded-lg border border-rule-strong bg-raised p-2 text-sm">
                Challenges the claim: <Link href={`/post/${post.challengesClaim.postId}#claim-${post.challengesClaim.id}`} className="link">“{excerpt(post.challengesClaim.text, 140)}”</Link>
              </p>
            ) : null}
            <SensitiveCover sensitive={post.sensitive && post.media.length > 0} className="mt-4">
              <Media post={post} />
            </SensitiveCover>
            <div className="mt-4"><ClaimText body={post.body} claims={post.claims} /></div>
            <TranslatePost postId={post.id} language={post.language} />
            {post.media.length === 0 && !post.poll && !post.event && !post.quoteOf && linkOf(post, siteBase().host) ? <LinkCard postId={post.id} /> : null}
            {post.event ? <EventBlock event={post.event} /> : null}
            {post.poll ? <PollBlock poll={post.poll} authorId={post.authorId} /> : null}
            <QuotedPost post={post.quoteOf} quoted={post.quoted} />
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

            {/* (what a person does with a post: in the app only. The website shows the post, how many liked it, and Share.) */}
            {post._count.votes ? <p className="mt-5 text-sm text-ink-soft app:hidden">{plural(post._count.votes, "like")}</p> : null}
            <div className="mt-5 flex flex-wrap items-center gap-2 border-y border-rule py-3">
              <form action={likeAction} data-acts>
                <input type="hidden" name="postId" value={post.id} />
                <input type="hidden" name="returnTo" value={returnTo} />
                <button type="submit" className="button button-small" aria-pressed={marks.liked.has(post.id)} title="Likes are shown but never change where a post appears">
                  Like{post._count.votes ? ` · ${post._count.votes}` : ""}
                </button>
              </form>
              {/* (its author continues it instead: a reply to its latest part, lib/posts/threads.ts) */}
              {viewer?.id === post.authorId && !post.parentId ? null : <Link href={`/new?replyTo=${post.id}`} className="button button-small" data-acts>Reply</Link>}
              {viewer?.id === post.authorId && !post.parentId ? <Link href={`/new?replyTo=${latest.id}`} className="button button-small" data-acts>Add to thread</Link> : null}
              <SaveButton look="button" postId={post.id} saved={marks.saved.has(post.id)} />
              <ShareButton path={`/post/${post.id}`} title={post.headline || excerpt(post.body, 90)} message={`/messages/new?post=${post.id}`} />
              {post.parentId ? null : <Link href={`/new?quote=${post.id}`} className="button button-small" data-acts>Quote</Link>}
              {/* (its author, or a moderator: whether its pictures or videos were made with AI) */}
              {post.media.length && viewer && (viewer.id === post.authorId || viewer.role === "MODERATOR" || viewer.role === "ADMIN") ? (
                <form action={aiMadeAction} data-acts>
                  <input type="hidden" name="postId" value={post.id} />
                  <input type="hidden" name="aiMade" value={post.aiMade ? "no" : "yes"} />
                  <button type="submit" className="button button-small button-quiet" aria-pressed={post.aiMade}>{post.aiMade ? "Unmark as made with AI" : "Mark as made with AI"}</button>
                </form>
              ) : null}
              {/* (its author, or a moderator: whether its pictures and videos are covered as upsetting) */}
              {post.media.length && viewer && (viewer.id === post.authorId || viewer.role === "MODERATOR" || viewer.role === "ADMIN") ? (
                <form action={sensitiveAction} data-acts>
                  <input type="hidden" name="postId" value={post.id} />
                  <input type="hidden" name="sensitive" value={post.sensitive ? "no" : "yes"} />
                  <button type="submit" className="button button-small button-quiet" aria-pressed={post.sensitive}>{post.sensitive ? "Uncover" : "Cover as upsetting"}</button>
                </form>
              ) : null}
              {/* (its author has their own tools in its place: nobody reports their own post) */}
              {viewer?.id === post.authorId ? (
                <span className="contents" data-acts><OwnerTools post={post} pinned={pinnedId === post.id} /></span>
              ) : (
                <details id="report" className="relative scroll-mt-24" open={reporting} data-acts>
                  <summary className="button button-small button-quiet list-none">Report this post</summary>
                  <div className="mt-2 w-full max-w-md rounded-lg border border-rule bg-raised p-3 sm:absolute sm:left-0 sm:z-10 sm:w-96 sm:shadow-lg">
                    {viewer ? (
                      <ReportForm postId={post.id} returnTo={returnTo} kind={asked === "misleading" ? "MISLEADING" : undefined} />
                    ) : (
                      <p className="text-sm"><SignInOrGetApp returnTo={returnTo} /> to report a post.</p>
                    )}
                  </div>
                </details>
              )}
            </div>
          </>
        )}
      </article>

      {parts.length ? (
        <ol id="thread" aria-label="Thread" className="mt-4 scroll-mt-20 space-y-3 border-l-2 border-brand pl-3 sm:pl-5">
          {parts.map((part) => (
            <Reply key={part.id} post={part} now={now} viewer={viewer} helped={marks.helpful} returnTo={returnTo} revisions={revisionsOf(part.id)} label={partLabel(part.id) ?? undefined}>
              {null}
            </Reply>
          ))}
        </ol>
      ) : null}

      {!post.removedAt && post.claims.length ? (
        <section aria-labelledby="claims-title" className="mt-8">
          <h2 id="claims-title" className="headline text-2xl">Claims and evidence</h2>
          <p className="mt-2 text-sm app:hidden">To challenge a claim or add evidence, <Link href="/app" className="link">get the app</Link>.</p>
          {viewer ? null : (
            <p className="mt-2 hidden text-sm app:block" data-acts>
              <Link href={`/signin?callbackUrl=${encodeURIComponent(returnTo)}`} className="link">Sign in</Link> to challenge a claim or add evidence.
            </p>
          )}
          <div className="mt-3"><Claims post={post} viewer={viewer} helped={marks.helpful} returnTo={returnTo} /></div>
        </section>
      ) : null}

      <section aria-labelledby="discussion-title" className="mt-8">
        <h2 id="discussion-title" className="headline text-2xl">Discussion{discussion.some((reply) => !reply.removedAt) ? ` (${discussion.filter((reply) => !reply.removedAt).length})` : ""}</h2>
        {/* (no line saying how replies are ordered or that a claim can be challenged: the order shows itself, and each
            claim has its own "Challenge this claim") */}
        {discussion.length ? tree(post.id, 0) : <p className="mt-3 text-ink-soft">No replies yet.</p>}
      </section>
    </div>
  );
}
