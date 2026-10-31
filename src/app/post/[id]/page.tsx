// One post: its label (Verified, Unverified, Disputed or False) and how well supported it is, what was reported, each
// claim with its badge on the sentence itself, what is known about it ("Context": what verifiers found, its witnesses,
// where it came from), the evidence for and against every claim, the Breakdown, and the discussion.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { addToEventAction, startEventAction, takeOutOfEventAction } from "@/app/actions";
import { eventsFor } from "@/lib/events";
import { repliesOn } from "@/lib/safety/complaints";
import { SLOW_CHOICES, waitWords } from "@/lib/posts/slow-mode";
import { NOTE_TEXT_MAX, NOTE_TEXT_MIN, notesOn } from "@/lib/posts/community-notes";
import { addNoteAction, answerInvitationAction, approveCommentAction, helpfulCommentAction, slowModeAction, thankAction, declineCommentAction, hidePostAction, inviteCollaboratorAction, rateNoteAction, removeCollaboratorAction, removeCommentAction, removeNoteAction, showPostAction } from "@/app/actions";
import { COLLABORATORS_MAX, collaboratorsOf } from "@/lib/posts/collaborators";
import { hideWhoAndWhere, shownAuthor } from "@/lib/posts/anonymous";
import { aiMadeAction, appealAction, pinCommentAction, decideAppealAction, deletePostAction, pinAction, sensitiveAction, verifyAction, withdrawVerdictAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { ClaimSummary } from "@/components/claims/badge";
import { ConfidenceMeter } from "@/components/posts/confidence-meter";
import { CorroborateButton } from "@/components/posts/corroborate-button";
import { StatusLabel } from "@/components/posts/status-label";
import { ReadingMode } from "@/components/posts/reading-mode";
import { DevelopingMark } from "@/components/posts/developing-mark";
import { isDeveloping, latestPart } from "@/lib/posts/developing";
import { SignInOrGetApp } from "@/components/shell/app-only";
import { BreakdownOpener } from "@/components/claims/breakdown-opener";
import { ClaimPanel } from "@/components/claims/claim-panel";
import { ClaimText } from "@/components/claims/claim-text";
import { CountView } from "@/components/posts/count-view";
import { FirstPosted, SourceLabels } from "@/components/posts/credibility";
import { SaveCopyButton } from "@/components/posts/save-copy";
import { LinkCard } from "@/components/posts/link-card";
import { TranslatePost } from "@/components/posts/translate-post";
import { PollBlock } from "@/components/posts/poll";
import { Byline, CoAuthors, Times, AuthorPicture } from "@/components/posts/post-card";
import { EventBlock } from "@/components/posts/event-block";
import { QuotedPost } from "@/components/posts/quoted-post";
import { ReportForm } from "@/components/posts/report-form";
import { SensitiveCover } from "@/components/posts/sensitive-cover";
import { CommentIcon } from "@/components/posts/comments-button";
import { LikeButton } from "@/components/posts/like-button";
import { SaveButton } from "@/components/posts/save-button";
import { ShareButton } from "@/components/posts/share-button";
import { ViewablePicture } from "@/components/media/viewable-picture";
import { db } from "@/lib/db";
import { madeWithAi } from "@/lib/posts/credibility";
import { captureLabel } from "@/lib/posts/capture";
import { confidenceOf } from "@/lib/posts/confidence";
import { witnessesOf } from "@/lib/posts/corroboration";
import { labelWords, STANCE_MEANING, STATUS_MEANING, STATUS_WORDS } from "@/lib/posts/labels";
import { NOTE_MAX, NOTE_MIN, REASON_MAX, SOURCES_MAX, decisionsOn, verifierPhrase, viewerVerifies } from "@/lib/posts/verification";
import { dayOnly, excerpt, fullDate, placeWord, plural, postKind, timeAgo, viewsWord } from "@/lib/site/format";
import { asProvenance, describeProvenance } from "@/lib/media/credentials";
import { REMOVAL_LABEL, type RemovalReason } from "@/lib/moderation/removal-reasons";
import { linkOf } from "@/lib/posts/link-rules";
import { editsSentence } from "@/lib/media/picture-edits";
import { videoEditsSentence } from "@/lib/media/video-edits";
import { hasMutedWord, quietFor } from "@/lib/moderation/mutes";
import { getPost, viewerMarks, type FullPost } from "@/lib/posts/queries";
import { partsOf, placeInThread } from "@/lib/posts/threads";
import { getViewer, type Viewer } from "@/lib/accounts/session";
import { shareMeta, siteBase } from "@/lib/site/share";
import { hostOf } from "@/lib/site/text";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/post/[id]">): Promise<Metadata> {
  const { id } = await params;
  const found = await getPost(id);
  if (!found || found.post.removedAt) return { title: "Post" };
  // (a verified post: its card, with its label and sources, ./card/route.tsx)
  if (found.post.status === "VERIFIED" && found.post.stance !== "OPINION") {
    return shareMeta({ title: found.post.headline || excerpt(found.post.body, 70), description: excerpt(found.post.body, 160), picture: `/post/${found.post.id}/card`, large: true });
  }
  // (its first picture, or what its video shows first, as the small picture the site makes of it)
  // (none for one that may be upsetting: another app would show it uncovered)
  const shown = found.post.sensitive ? null : found.post.media.find((file) => file.kind === "IMAGE" || file.kind === "VIDEO");
  return shareMeta({ title: found.post.headline || excerpt(found.post.body, 70), description: excerpt(found.post.body, 160), picture: shown ? `/media/${shown.id}/small` : null });
}

/** An earlier wording, until `replacedAt`; `correction`: the edit that replaced it corrected a mistake (`note`: what). */
/** A post this long (in characters) is long-form: it offers reading mode. */
const READING_MODE_FROM = 600;

type Revision = { id: string; headline: string | null; body: string; replacedAt: Date; correction: boolean; note: string | null };

/**
 * "Edited" and, for anyone who wants to see, every earlier wording; a correction, marked as one, in plain view (the
 * owner's spec: "public log of changes to a post, with corrections clearly marked").
 */
function Edited({ post, revisions, now }: { post: FullPost; revisions: Revision[]; now: Date }) {
  if (!post.editedAt) return null;
  const corrected = revisions.find((revision) => revision.correction);
  return (
    <>
      {corrected ? (
        <p className="mt-2 rounded-lg border-l-4 border-[color:var(--unverified-ink)] bg-surface px-3 py-2 text-sm" data-correction>
          <strong className="font-semibold">Corrected</strong>{" "}
          <time dateTime={corrected.replacedAt.toISOString()} title={fullDate(corrected.replacedAt)}>{timeAgo(corrected.replacedAt, now)}</time>
          {corrected.note ? `: ${corrected.note}` : null}
        </p>
      ) : null}
      <details className="mt-1 text-sm text-ink-soft">
        <summary className="cursor-pointer">
          Edited <time dateTime={post.editedAt.toISOString()} title={fullDate(post.editedAt)}>{timeAgo(post.editedAt, now)}</time> · see what it said before
        </summary>
        <ol className="mt-2 space-y-3">
          {revisions.map((revision) => (
            <li key={revision.id} className="rounded-2xl bg-surface p-3 text-ink">
              <p className="text-xs text-ink-soft">
                Until {fullDate(revision.replacedAt)}
                {revision.correction ? <> · <strong className="font-semibold text-ink">then corrected</strong>{revision.note ? `: ${revision.note}` : ""}</> : null}
              </p>
              {revision.headline ? <p className="headline mt-1">{revision.headline}</p> : null}
              <p className="mt-1 whitespace-pre-wrap">{revision.body}</p>
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}

/** For the person who wrote it: change it, see how it was received (Insights), pin it, or delete it. */
function OwnerTools({ post, pinned = false, asked = [] }: { post: FullPost; pinned?: boolean; asked?: Awaited<ReturnType<typeof collaboratorsOf>> }) {
  return (
    <>
      <Link href={`/post/${post.id}/edit`} className="button button-small">Edit</Link>
      {post.parentId ? null : <Link href={`/post/${post.id}/insights`} className="button button-small">Insights</Link>}
      {/* (out of everyone else's sight, without deleting it: lib/posts/hidden.ts) */}
      {post.parentId ? null : (
        <form action={hidePostAction}>
          <input type="hidden" name="postId" value={post.id} />
          <button type="submit" className="button button-small" title="Only you will see it, until you show it again">Hide</button>
        </form>
      )}
      {post.parentId ? null : <a href={`/post/${post.id}/evidence`} className="button button-small" download title="Everything Prosophic holds about it, with its files' fingerprints">Evidence file</a>}
      {/* (a heated discussion slowed: lib/posts/slow-mode.ts) */}
      {post.parentId ? null : (
        <form action={slowModeAction} className="flex items-center gap-1" data-slow-tools>
          <input type="hidden" name="postId" value={post.id} />
          <select name="seconds" defaultValue={post.slowSeconds ?? ""} aria-label="Slow mode" className="field w-auto py-1 text-sm">
            <option value="">No slow mode</option>
            {SLOW_CHOICES.map((seconds) => <option key={seconds} value={seconds}>A comment every {waitWords(seconds)}</option>)}
          </select>
          <button type="submit" className="button button-small">Set</button>
        </form>
      )}
      {/* (co-authors: on their profiles too, once they accept; never on an anonymous post: lib/posts/collaborators.ts) */}
      {post.parentId || post.anonymous ? null : (
        <details className="relative" data-co-author-tools>
          <summary className="button button-small list-none">Co-authors{asked.length ? ` · ${asked.length}` : ""}</summary>
          <div className="mt-2 w-full max-w-sm rounded-2xl bg-surface p-3 text-sm sm:absolute sm:left-0 sm:z-10 sm:w-80 sm:shadow-lg">
            {asked.length ? (
              <ul className="mb-2 divide-y divide-rule">
                {asked.map((one) => (
                  <li key={one.userId} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate">@{one.user.username}{one.acceptedAt ? "" : " (asked)"}</span>
                    <form action={removeCollaboratorAction}>
                      <input type="hidden" name="postId" value={post.id} />
                      <input type="hidden" name="userId" value={one.userId} />
                      <button type="submit" className="link">{one.acceptedAt ? "Take off" : "Take back"}</button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : null}
            {asked.length < COLLABORATORS_MAX ? (
              <ActionForm action={inviteCollaboratorAction} submitLabel="Ask" submitClassName="button button-small" className="space-y-1">
                <input type="hidden" name="postId" value={post.id} />
                <label htmlFor={`co-author-${post.id}`} className="block">Ask someone to be a co-author: the post is on their profile too once they accept.</label>
                <input id={`co-author-${post.id}`} name="username" required maxLength={40} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="@username" className="field" />
              </ActionForm>
            ) : null}
          </div>
        </details>
      )}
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
        <div className="mt-2 w-full max-w-sm rounded-2xl bg-surface p-3 text-sm sm:absolute sm:left-0 sm:z-10 sm:w-80 sm:shadow-lg">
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
  // (out of view by its author's own choice, or the reporter's: lib/posts/hidden.ts)
  // (a comment waiting for approval is not there for anyone else yet: lib/safety/comments.ts)
  if (post.removalReason === "HIDDEN" || post.removalReason === "PENDING") return <div className="card p-4"><p className="font-semibold">This post is not available.</p></div>;
  if (post.removalReason === "BY_REPORTER") {
    return (
      <div className="card p-4">
        <p className="font-semibold">Removed by the reporter whose post this is.</p>
        <p className="mt-1 text-sm text-ink-soft">A challenge with evidence can never be removed this way.</p>
      </div>
    );
  }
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
            <video src={`/media/${file.id}`} controls preload="metadata" className="max-h-[70vh] w-full rounded-2xl bg-surface bg-black" aria-label={file.altText ?? "Video"}>
              {/* (captions and labels its reporter put on it: lib/media/video-words.ts) */}
              {file.words ? <track kind="captions" src={`/media/${file.id}/words`} srcLang="en" label="Words by the reporter" default /> : null}
            </video>
          ) : file.kind === "AUDIO" ? (
            // (a report in sound alone, for when filming was not safe)
            <div className="rounded-2xl bg-surface p-3" data-sound-report>
              <p className="mb-2 text-sm font-semibold">Sound only</p>
              <audio src={`/media/${file.id}`} controls preload="metadata" className="w-full" aria-label={file.altText ?? "A sound recording"} />
            </div>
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
function Reply({ post, children, now, viewer, helped, returnTo, revisions, muted = false, label, answers, pin, rootAuthorId, helpful }: { helpful?: { count: number; mine: boolean }; post: FullPost; children: React.ReactNode; now: Date; viewer: { id: string } | null; helped: ReadonlySet<string>; returnTo: string; revisions: Revision[]; muted?: boolean; label?: string; answers?: { id: string; label: string } | null; pin?: { postId: string; pinned: boolean; mine: boolean }; rootAuthorId?: string }) {
  // (a comment waiting for approval: only its writer and the post's author get this far, lib/safety/comments.ts)
  const waiting = post.removalReason === "PENDING";
  const reporterHere = Boolean(viewer && rootAuthorId === viewer.id && post.authorId !== viewer.id);
  const reply = (
      <article className={`border-b py-3 ${waiting ? "border-dashed border-rule-strong" : "border-rule"}`} data-waiting={waiting || undefined}>
        {pin?.pinned ? <p className="mb-1 text-xs font-semibold text-ink-soft" data-pinned>Pinned by the reporter</p> : null}
        {waiting ? (
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">{reporterHere ? "Waiting for your approval: nobody else sees it yet." : "Waiting for the reporter's approval: only you and they see it."}</span>
            {reporterHere ? (
              <>
                <form action={approveCommentAction}>
                  <input type="hidden" name="commentId" value={post.id} />
                  <button type="submit" className="button button-small button-primary">Approve</button>
                </form>
                <form action={declineCommentAction}>
                  <input type="hidden" name="commentId" value={post.id} />
                  <button type="submit" className="button button-small button-quiet">Decline</button>
                </form>
              </>
            ) : null}
          </div>
        ) : null}
        <p className="text-sm text-ink-soft">
          {label ? <><strong className="font-semibold text-ink">{label}</strong> · </> : null}
          <Byline author={shownAuthor(post)} picture /> · <Times createdAt={post.createdAt} eventAt={null} now={now} />
        </p>
        {answers ? <p className="mt-1 text-sm"><a href={`#post-${answers.id}`} className="link">Answers {answers.label}</a></p> : null}
        {post.removedAt && !waiting ? (
          <div className="mt-2"><Removed post={post} /></div>
        ) : (
          <>
            {post.challengesClaim ? (
              <p className="mt-2 rounded-2xl bg-surface-strong bg-raised p-2 text-sm">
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
              {/* (the helpful ones come first: lib/posts/appreciation.ts) */}
              {helpful && viewer?.id !== post.authorId ? (
                <form action={helpfulCommentAction} data-acts>
                  <input type="hidden" name="commentId" value={post.id} />
                  <button type="submit" className="button button-small button-quiet" aria-pressed={helpful.mine}>Helpful{helpful.count ? ` · ${helpful.count}` : ""}</button>
                </form>
              ) : null}
              {viewer?.id === post.authorId ? <OwnerTools post={post} /> : null}
              {/* (the reporter whose post it is may take down a comment on it: never a challenge with evidence) */}
              {reporterHere && !waiting && !post.challengesClaim ? (
                <details className="relative">
                  <summary className="button button-small button-quiet list-none">Remove</summary>
                  <form action={removeCommentAction} className="mt-2 rounded-2xl bg-surface p-3 text-sm sm:absolute sm:z-10 sm:w-72 sm:shadow-lg">
                    <input type="hidden" name="commentId" value={post.id} />
                    <p>Remove this comment from your post? It will say you removed it.</p>
                    <button type="submit" className="button button-small mt-2">Remove it</button>
                  </form>
                </details>
              ) : null}
              {/* (the post's reporter: this comment above the others, or not) */}
              {pin?.mine ? (
                <form action={pinCommentAction}>
                  <input type="hidden" name="postId" value={pin.postId} />
                  <input type="hidden" name="commentId" value={pin.pinned ? "" : post.id} />
                  <button type="submit" className="button button-small button-quiet" aria-pressed={pin.pinned}>{pin.pinned ? "Unpin" : "Pin above the others"}</button>
                </form>
              ) : null}
            </div>
          </>
        )}
      </article>
  );
  return (
    <li id={`post-${post.id}`} className="scroll-mt-20">
      {muted && !post.removedAt ? (
        <details>
          <summary className="cursor-pointer rounded-2xl bg-surface p-3 text-sm text-ink-soft">A muted reply: show it</summary>
          <div className="mt-2">{reply}</div>
        </details>
      ) : (
        reply
      )}
      {children}
    </li>
  );
}

/** What the Context section shows (`contextOf`). */
type Known = Awaited<ReturnType<typeof contextOf>>;

/** What is known about a post, for its Context section. */
async function contextOf(post: FullPost, viewer: Viewer | null) {
  const [confidence, decisions, witnesses, said, openAppeal, lastAppeal, verifies, replies, notes] = await Promise.all([
    confidenceOf(post.id),
    decisionsOn(post.id),
    witnessesOf(post.id),
    viewer ? db.vote.count({ where: { userId: viewer.id, postId: post.id, kind: "CORROBORATE" } }) : 0,
    db.appeal.findFirst({ where: { postId: post.id, status: "OPEN" }, select: { id: true, reason: true, createdAt: true, authorId: true } }),
    db.appeal.findFirst({ where: { postId: post.id, status: { not: "OPEN" } }, orderBy: { decidedAt: "desc" }, select: { status: true, decisionNote: true, decidedAt: true } }),
    viewer?.id === post.authorId ? null : viewerVerifies(viewer),
    // (rights of reply a moderator published: lib/safety/complaints.ts)
    repliesOn(post.id),
    // (notes from people on Prosophic: lib/posts/community-notes.ts)
    notesOn(post.id, viewer?.id ?? null),
  ]);
  // (its reporter, or a verifier: the events it could be added to, if it is in none)
  const mayEvent = Boolean(viewer) && (viewer?.id === post.authorId || Boolean(verifies));
  const events = mayEvent && !post.incidentId ? await eventsFor(post) : [];
  // (where a witness's phone works out how near it is: the exact spot, where the reporter shared it, or else the place)
  const point = post.preciseLocationOptIn && post.preciseLatitude !== null && post.preciseLongitude !== null
    ? { latitude: post.preciseLatitude, longitude: post.preciseLongitude }
    : post.location?.latitude != null && post.location.longitude != null
      ? { latitude: post.location.latitude, longitude: post.location.longitude }
      : null;
  return { confidence, decisions, witnesses, said: said > 0, openAppeal, lastAppeal, verifies, point, mayEvent, events, replies, notes };
}

/**
 * "Context", above the discussion (the owner's spec: "summary of what's known, sources, and verifier notes before
 * people read the replies"): its label and what it means, what verifiers found (with their sources), its claims, its
 * witnesses ("I saw this too"), and where it came from. Its reporter can appeal a Disputed or False label here; a
 * verifier labels it here, and decides an appeal.
 */
function Context({ post, known, viewer }: { post: FullPost; known: Known; viewer: Viewer | null }) {
  const mine = viewer?.id === post.authorId;
  const opinion = labelWords(post.status, post.stance) === "Opinion";
  const standing = known.decisions.find((decision) => !decision.withdrawnAt);
  return (
    <section id="context" aria-labelledby="context-title" className="mt-8 scroll-mt-20" data-reading-hide>
      <h2 id="context-title" className="headline text-2xl">Context</h2>
      <div className="card mt-3 space-y-5 p-4">
        <div>
          <p className="flex flex-wrap items-center gap-2">
            <StatusLabel status={post.status} stance={post.stance} />
            <span className="text-sm">{opinion ? STANCE_MEANING.OPINION : STATUS_MEANING[post.status]}</span>
          </p>
          {opinion ? <p className="hint mt-1">An opinion is not checked as a report is. It can still be found disputed or false.</p> : null}
          <p className="hint mt-1">Likes, views and shares never change a label. <Link href="/how-it-works#labels" className="link">How labels work</Link></p>
        </div>

        <div>
          <h3 className="kicker">What verifiers found</h3>
          {known.decisions.length ? (
            <ol className="mt-2 space-y-3">
              {known.decisions.map((decision) => (
                <li key={decision.id} className={`border-l-2 pl-3 ${decision.withdrawnAt ? "border-rule text-ink-soft" : "border-ink"}`} data-decision={decision.verdict.toLowerCase()}>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <StatusLabel status={decision.verdict} />
                    <span>
                      {decision.verifier.displayName || (decision.verifier.username ? `@${decision.verifier.username}` : "A verifier")}, {verifierPhrase(decision.kind)} ·{" "}
                      <time dateTime={decision.createdAt.toISOString()}>{fullDate(decision.createdAt)}</time>
                      {decision.withdrawnAt ? " · withdrawn" : ""}
                    </span>
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">{decision.note}</p>
                  {decision.sources.length ? (
                    <ul className="mt-1 list-disc pl-5 text-sm">
                      {decision.sources.map((source) => (
                        <li key={source}>
                          <a href={source} target="_blank" rel="noopener noreferrer nofollow" className="link">{hostOf(source) || source}</a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-1 text-sm text-ink-soft">
              No verifier has looked at it yet.{post.claims.length ? " Its label comes from the evidence on its claims." : ""}
            </p>
          )}
        </div>

        {/* (context from people on Prosophic, shown once others found it helpful: never the post's label) */}
        {known.notes.shown.length || known.notes.waiting.length || (viewer && !mine) ? (
          <div data-community-notes>
            <h3 className="kicker">Notes from people on Prosophic</h3>
            {known.notes.shown.length ? (
              <ul className="mt-2 space-y-3">
                {known.notes.shown.map((note) => (
                  <li key={note.id} className="border-l-2 border-ink pl-3">
                    <p className="whitespace-pre-wrap">{note.text}</p>
                    <p className="hint mt-1">
                      {note.sourceUrl ? <><a href={note.sourceUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className="link">{hostOf(note.sourceUrl) || "Source"}</a> · </> : null}
                      {note.helpful === 1 ? "1 person" : `${note.helpful} people`} found this helpful
                    </p>
                    {viewer?.role === "MODERATOR" || viewer?.role === "ADMIN" ? (
                      <form action={removeNoteAction} data-acts>
                        <input type="hidden" name="postId" value={post.id} />
                        <input type="hidden" name="noteId" value={note.id} />
                        <button type="submit" className="link text-sm">Take it away</button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {known.notes.waiting.length && !mine ? (
              <details className="mt-2 text-sm" data-acts>
                <summary className="cursor-pointer font-semibold">Rate {known.notes.waiting.length === 1 ? "a note" : `${known.notes.waiting.length} notes`} waiting to be shown</summary>
                <ul className="mt-2 space-y-2">
                  {known.notes.waiting.map((note) => (
                    <li key={note.id} className="rounded-2xl bg-surface p-2">
                      <p className="whitespace-pre-wrap">{note.text}</p>
                      {note.sourceUrl ? <a href={note.sourceUrl} target="_blank" rel="noopener noreferrer nofollow ugc" className="link">{hostOf(note.sourceUrl) || "Source"}</a> : null}
                      <form action={rateNoteAction} className="mt-1 flex gap-2">
                        <input type="hidden" name="postId" value={post.id} />
                        <input type="hidden" name="noteId" value={note.id} />
                        <button type="submit" name="helpful" value="yes" className="button button-small">Helpful</button>
                        <button type="submit" name="helpful" value="no" className="button button-small button-quiet">Not helpful</button>
                      </form>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {viewer && !mine ? (
              <details className="mt-2 text-sm" data-acts>
                <summary className="cursor-pointer font-semibold">{known.notes.mine ? "Change your note" : "Add a note"}</summary>
                <ActionForm action={addNoteAction} submitLabel="Send it" submitClassName="button button-small" className="mt-2 space-y-2">
                  <input type="hidden" name="postId" value={post.id} />
                  <textarea name="text" required minLength={NOTE_TEXT_MIN} maxLength={NOTE_TEXT_MAX} rows={3} aria-label="What readers should know" placeholder="What should readers know?" className="field" />
                  <input name="sourceUrl" inputMode="url" aria-label="A source" placeholder="A source (a link, optional)" className="field" />
                </ActionForm>
              </details>
            ) : null}
          </div>
        ) : null}

        {/* (what someone it names asked to have said with it, published by a moderator: a right of reply) */}
        {known.replies.length ? (
          <div data-right-of-reply>
            <h3 className="kicker">Replies from those it names</h3>
            <ul className="mt-2 space-y-3">
              {known.replies.map((reply) => (
                <li key={reply.id} className="border-l-2 border-ink pl-3">
                  <p className="text-sm font-semibold">{reply.name} replies</p>
                  <p className="mt-1 whitespace-pre-wrap">{reply.replyText}</p>
                  <p className="hint mt-1">A right of reply, published by Prosophic&apos;s moderators{reply.decidedAt ? ` ${fullDate(reply.decidedAt)}` : ""}.</p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {post.claims.length ? (
          <div>
            <h3 className="kicker">Its claims</h3>
            <div className="mt-2"><ClaimSummary claims={post.claims} /></div>
            <a href="#claims-title" className="link mt-1 inline-block text-sm">The evidence for and against each</a>
          </div>
        ) : null}

        {opinion ? null : (
          <div>
            <h3 className="kicker">Witnesses</h3>
            <div className="mt-1">
              <CorroborateButton postId={post.id} said={known.said} witnesses={known.witnesses.witnesses} onScene={known.witnesses.onScene} point={known.point} signedIn={Boolean(viewer)} mine={mine} />
            </div>
          </div>
        )}

        <div>
          <h3 className="kicker">Where it came from</h3>
          <FirstPosted media={post.media} className="mt-1" />
          <Link href={`/post/${post.id}/source`} className="link mt-1 inline-block text-sm">How it spread</Link>
          {/* (confirmed: a picture of it with its label and sources, to share, ./card/route.tsx) */}
          {post.status === "VERIFIED" && !opinion ? (
            <p className="mt-1 text-sm">
              <a href={`/post/${post.id}/card`} className="link" target="_blank" rel="noopener">The verified card, to share as a picture</a>
            </p>
          ) : null}
        </div>

        {/* the event it is a report of (lib/events): its page has every report of the same incident */}
        {post.incident && !post.incident.mergedIntoId ? (
          <div data-event={post.incident.id}>
            <h3 className="kicker">Part of an event</h3>
            <p className="mt-1"><Link href={`/events/${post.incident.id}`} className="link font-semibold">{post.incident.title}</Link></p>
            {known.mayEvent ? (
              <form action={takeOutOfEventAction} className="mt-2" data-acts>
                <input type="hidden" name="postId" value={post.id} />
                <button type="submit" className="button button-small button-quiet">Not of this event: take it out</button>
              </form>
            ) : null}
          </div>
        ) : known.mayEvent ? (
          <details data-acts>
            <summary className="cursor-pointer font-semibold">An event: every report of it on one page</summary>
            <form action={startEventAction} className="mt-3 space-y-2">
              <input type="hidden" name="postId" value={post.id} />
              <label htmlFor="event-title" className="label">Start one from this report (its name)</label>
              <input id="event-title" name="title" maxLength={140} defaultValue={post.headline ?? ""} className="field" />
              <button type="submit" className="button button-small button-primary">Start an event</button>
            </form>
            {known.events.length ? (
              <ActionForm action={addToEventAction} submitLabel="Add it" className="mt-4 space-y-2" submitClassName="button button-small">
                <input type="hidden" name="postId" value={post.id} />
                <label htmlFor="event-join" className="label">Or add it to an event already reported</label>
                <select id="event-join" name="incidentId" className="field" required>
                  {known.events.map((one) => <option key={one.id} value={one.id}>{one.title}{one.location ? ` (${one.location.name})` : ""}</option>)}
                </select>
              </ActionForm>
            ) : null}
          </details>
        ) : null}

        {mine && (post.status === "DISPUTED" || post.status === "FALSE") ? (
          <div data-appeal>
            <h3 className="kicker">Think the label is wrong?</h3>
            {known.openAppeal ? (
              <p className="mt-1 text-sm">You appealed {fullDate(known.openAppeal.createdAt)}. A verifier who did not make the decision will look at it, and you will be told what they decide.</p>
            ) : (
              <>
                {known.lastAppeal ? (
                  <p className="mt-1 text-sm text-ink-soft">
                    Your last appeal was {known.lastAppeal.status === "UPHELD" ? "upheld" : "not upheld"}{known.lastAppeal.decisionNote ? `: ${known.lastAppeal.decisionNote}` : "."}
                  </p>
                ) : null}
                <details className="mt-2">
                  <summary className="button button-small list-none">Appeal this label</summary>
                  <ActionForm action={appealAction} submitLabel="Send the appeal" className="mt-3 space-y-3">
                    <input type="hidden" name="postId" value={post.id} />
                    <div>
                      <label htmlFor="appeal-reason" className="label">Why is it wrong, and what shows it?</label>
                      <textarea id="appeal-reason" name="reason" required minLength={NOTE_MIN} maxLength={REASON_MAX} rows={4} className="field" />
                    </div>
                  </ActionForm>
                </details>
              </>
            )}
          </div>
        ) : null}

        {known.verifies ? (
          <details className="rounded-2xl bg-surface p-3" data-verifier-tools>
            <summary className="cursor-pointer font-semibold">Label it: you verify as {/^[aeiou]/i.test(verifierPhrase(known.verifies)) ? "an" : "a"} {verifierPhrase(known.verifies)}</summary>
            <ActionForm action={verifyAction} submitLabel="Save the decision" className="mt-3 space-y-3">
              <input type="hidden" name="postId" value={post.id} />
              <fieldset>
                <legend className="label">Its label</legend>
                <div className="flex flex-wrap gap-4">
                  {(["VERIFIED", "DISPUTED", "FALSE"] as const).map((verdict) => (
                    <label key={verdict} className="inline-flex items-center gap-2">
                      <input type="radio" name="verdict" value={verdict} required className="h-4 w-4 accent-[var(--brand)]" />
                      {STATUS_WORDS[verdict]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor="verify-note" className="label">What did you check, and what did it show?</label>
                <textarea id="verify-note" name="note" required minLength={NOTE_MIN} maxLength={NOTE_MAX} rows={3} className="field" />
              </div>
              <div>
                <label htmlFor="verify-sources" className="label">Sources: links, one a line (up to {SOURCES_MAX}, optional)</label>
                <textarea id="verify-sources" name="sources" rows={3} className="field font-mono text-sm" />
              </div>
              <p className="hint">Shown on the post with your name. Its reporter is told; if it gets worse, so is everyone who saw or shared it.</p>
            </ActionForm>
            {standing ? (
              <form action={withdrawVerdictAction} className="mt-3">
                <input type="hidden" name="postId" value={post.id} />
                <button type="submit" className="button button-small button-quiet">Withdraw the decision standing (its claims&apos; evidence decides again)</button>
              </form>
            ) : null}
            {known.openAppeal && standing?.verifierId !== viewer?.id ? (
              <div className="mt-4 border-t border-rule pt-3" data-appeal-open>
                <p className="font-semibold">Its reporter appealed, {fullDate(known.openAppeal.createdAt)}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm">{known.openAppeal.reason}</p>
                <ActionForm action={decideAppealAction} submitLabel="Decide the appeal" className="mt-3 space-y-3">
                  <input type="hidden" name="appealId" value={known.openAppeal.id} />
                  <fieldset>
                    <legend className="label">Is the appeal upheld?</legend>
                    <div className="flex flex-wrap gap-4">
                      <label className="inline-flex items-center gap-2"><input type="radio" name="upheld" value="yes" required className="h-4 w-4 accent-[var(--brand)]" /> Upheld</label>
                      <label className="inline-flex items-center gap-2"><input type="radio" name="upheld" value="no" className="h-4 w-4 accent-[var(--brand)]" /> Not upheld</label>
                    </div>
                  </fieldset>
                  <fieldset>
                    <legend className="label">If upheld, its label is then</legend>
                    <div className="flex flex-wrap gap-4">
                      <label className="inline-flex items-center gap-2"><input type="radio" name="verdict" value="" defaultChecked className="h-4 w-4 accent-[var(--brand)]" /> What its evidence says</label>
                      {(["VERIFIED", "DISPUTED"] as const).map((verdict) => (
                        <label key={verdict} className="inline-flex items-center gap-2">
                          <input type="radio" name="verdict" value={verdict} className="h-4 w-4 accent-[var(--brand)]" />
                          {STATUS_WORDS[verdict]}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div>
                    <label htmlFor="appeal-note" className="label">Why? (its reporter reads this)</label>
                    <textarea id="appeal-note" name="note" required minLength={NOTE_MIN} maxLength={NOTE_MAX} rows={3} className="field" />
                  </div>
                </ActionForm>
              </div>
            ) : null}
          </details>
        ) : null}
      </div>
    </section>
  );
}

export default async function PostPage({ params, searchParams }: PageProps<"/post/[id]">) {
  const { id } = await params;
  const viewer = await getViewer();
  // (an anonymous post, and anything of its author's in it, shows nobody in particular; a place still held back is not
  // said: lib/posts/anonymous.ts)
  const found = hideWhoAndWhere(await getPost(id), viewer?.id);
  if (!found) notFound();
  // (a post its author hid is theirs to see as it was, and to show again: lib/posts/hidden.ts)
  const hiddenByMe = found.post.removalReason === "HIDDEN" && viewer?.id === found.post.authorId;
  const post = hiddenByMe ? { ...found.post, removedAt: null } : found.post;
  const { root } = found;
  // (a comment waiting for approval: its writer and the post's author see it, nobody else does: lib/safety/comments.ts)
  const replies = found.replies.filter((reply) => reply.removalReason !== "PENDING" || reply.authorId === viewer?.id || viewer?.id === (root?.authorId ?? found.post.authorId));
  // (a part of a thread is read in its thread, at its place: lib/posts/threads.ts)
  const place = await placeInThread(post);
  if (place) redirect(place);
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
  const revisionRows = edited.length ? await db.postRevision.findMany({ where: { postId: { in: edited } }, orderBy: { replacedAt: "desc" }, select: { id: true, postId: true, headline: true, body: true, replacedAt: true, correction: true, note: true } }) : [];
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
  // what is known about it (a post of its own that is still up): components below, "Context"
  const known = post.removedAt || post.parentId ? null : await contextOf(post, viewer);
  // its co-authors and the people asked (for its author), or the viewer's own invitation to be one
  const coAuthors = viewer?.id === post.authorId && !post.parentId ? await collaboratorsOf(post.id) : [];
  // (a tragedy: no like, thanks instead; and whether the reader thanked the reporter: lib/posts/appreciation.ts)
  const heavy = Boolean(post.sensitive || post.incident?.serious || post.incident?.memorial);
  const thanked = viewer ? (await db.vote.count({ where: { userId: viewer.id, kind: "THANK", postId: post.id } })) > 0 : false;
  // (a comment people found helpful: the helpful ones first)
  const helpfulVotes = replies.length ? await db.vote.findMany({ where: { kind: "HELPFUL_COMMENT", postId: { in: replies.map((reply) => reply.id) } }, select: { postId: true, userId: true } }) : [];
  const helpfulOf = (id: string) => ({ count: helpfulVotes.filter((vote) => vote.postId === id).length, mine: helpfulVotes.some((vote) => vote.postId === id && vote.userId === viewer?.id) });
  const invitation = viewer && viewer.id !== post.authorId && !post.parentId ? await db.postCollaborator.findUnique({ where: { postId_userId: { postId: post.id, userId: viewer.id } }, select: { acceptedAt: true } }) : null;
  // footage posted in response to it, the earliest first (each its own post, quoting it)
  const responses = post.removedAt || post.parentId
    ? []
    : hideWhoAndWhere(
        await db.post.findMany({
          where: { quoteOfId: post.id, removedAt: null, parentId: null, media: { some: { status: "READY", kind: { in: ["IMAGE", "VIDEO", "AUDIO"] } } } },
          orderBy: { createdAt: "asc" },
          take: 12,
          select: { id: true, body: true, anonymous: true, author: { select: { id: true, username: true, displayName: true } }, media: { where: { status: "READY" }, orderBy: { createdAt: "asc" }, take: 1, select: { id: true, kind: true } } },
        }),
        viewer?.id,
      );

  // the discussion as a tree: each reply under the reply it answers
  const childrenOf = new Map<string, FullPost[]>();
  for (const reply of discussion) {
    const under = reply.parentId && !partIds.has(reply.parentId) ? reply.parentId : post.id;
    childrenOf.set(under, [...(childrenOf.get(under) ?? []), reply]);
  }
  for (const list of childrenOf.values()) list.sort((one, other) => helpfulOf(other.id).count - helpfulOf(one.id).count);
  // (the comment the reporter pinned, first among those written on the post)
  const pinnedComment = post.pinnedCommentId;
  const tree = (parentId: string, depth: number): React.ReactNode => {
    const found = childrenOf.get(parentId);
    if (!found?.length) return null;
    const children = depth === 0 ? [...found].sort((one, other) => Number(other.id === pinnedComment) - Number(one.id === pinnedComment)) : found;
    return (
      <ol className={`mt-3 space-y-3 ${depth > 0 && depth < 4 ? "border-l-2 border-rule pl-3 sm:pl-5" : ""}`}>
        {children.map((reply) => (
          <Reply
            rootAuthorId={post.authorId}
            helpful={helpfulOf(reply.id)}
            key={reply.id}
            post={reply}
            now={now}
            viewer={viewer}
            helped={marks.helpful}
            returnTo={returnTo}
            revisions={revisionsOf(reply.id)}
            muted={isMuted(reply)}
            answers={reply.parentId && partIds.has(reply.parentId) ? { id: reply.parentId, label: partLabel(reply.parentId) ?? "a deleted part of the thread" } : null}
            pin={depth === 0 && reply.parentId === post.id && !reply.removedAt ? { postId: post.id, pinned: reply.id === pinnedComment, mine: viewer?.id === post.authorId } : undefined}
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
      {post.removedAt ? null : <CountView postId={post.id} title={post.headline || excerpt(post.body, 90)} />}
      {root ? (
        <p className="mb-3 text-sm">
          <Link href={`/post/${root.id}`} className="link">← In reply to: {root.headline || excerpt(root.body, 80)}</Link>
        </p>
      ) : null}

      {/* (asked to be a co-author of it, or one already: lib/posts/collaborators.ts) */}
      {invitation ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-ink p-3" data-co-author-invitation={invitation.acceptedAt ? "accepted" : "asked"}>
          <p className="text-sm">{invitation.acceptedAt ? "You are a co-author of this post: it is on your profile too." : "You were asked to be a co-author of this post. Accepted, it says so and is on your profile too."}</p>
          <div className="flex gap-2">
            {invitation.acceptedAt ? null : (
              <form action={answerInvitationAction}>
                <input type="hidden" name="postId" value={post.id} />
                <input type="hidden" name="accept" value="yes" />
                <button type="submit" className="button button-small button-primary">Accept</button>
              </form>
            )}
            <form action={invitation.acceptedAt ? removeCollaboratorAction : answerInvitationAction}>
              <input type="hidden" name="postId" value={post.id} />
              <input type="hidden" name="accept" value="no" />
              <button type="submit" className="button button-small button-quiet">{invitation.acceptedAt ? "Leave" : "Decline"}</button>
            </form>
          </div>
        </div>
      ) : null}
      {hiddenByMe ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-ink p-3" data-hidden-banner>
          <p className="text-sm"><strong className="font-semibold">Hidden.</strong> Only you can see this post, until you show it again.</p>
          <form action={showPostAction}>
            <input type="hidden" name="postId" value={post.id} />
            <button type="submit" className="button button-small button-primary">Show it again</button>
          </form>
        </div>
      ) : null}
      <article>
        {/* Who wrote it, first, as in the feed */}
        {post.removedAt ? null : (
          <div className="mb-2 flex items-center gap-3">
            <AuthorPicture author={post.author} size={44} />
            <div className="min-w-0 flex-1 leading-snug">
              <p>
                <Byline author={post.author} />
                <CoAuthors people={post.collaborators} />
                {post.community ? <> in <Link href={`/c/${post.community.slug}`} className="font-semibold text-ink hover:underline" data-community>{post.community.name}</Link></> : null}
              </p>
              <p className="text-[0.8125rem] text-ink-soft">
                <Times createdAt={post.createdAt} eventAt={post.eventAt} now={now} />
                {post.clip && post.views ? <> · {viewsWord(post.views)}</> : null}
              </p>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {post.removedAt || post.asking ? null : <StatusLabel status={post.status} stance={post.stance} href={known ? "#context" : undefined} />}
          {!post.removedAt && !post.parentId && isDeveloping({ ...post, latestPartAt: latestPart(post.authorId, [...replies].reverse().map((reply) => ({ ...reply, parent: { authorId: [post, ...replies].find((one) => one.id === reply.parentId)?.authorId ?? "" } }))) }, now) ? <DevelopingMark /> : null}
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
        </div>
        {post.removedAt ? (
          <div className="mt-3"><Removed post={post} /></div>
        ) : (
          <>
            {post.incident && !post.incident.mergedIntoId ? (
              <p className="mt-2 text-sm"><Link href={`/events/${post.incident.id}`} className="link font-semibold">Part of: {post.incident.title}</Link></p>
            ) : null}
            {post.headline ? <h1 className="headline mt-2 text-2xl sm:text-3xl">{post.headline}</h1> : <h1 className="sr-only">{excerpt(post.body, 80)}</h1>}
            <FirstPosted media={post.media} className="mt-1" />
            {/* (who reported it, firsthand or not, where its footage was made, whether with AI: lib/posts/credibility.ts) */}
            <SourceLabels className="mt-2" verifiedAs={post.author.verifiedAs} officialAs={post.author.officialAs} ai={madeWithAi(post)} status={post.status} stance={post.stance} capture={captureLabel(post.media)} />
            {/* (how well supported it is: beside its label, never in place of it. An opinion is not weighed as a report is.) */}
            {known?.confidence && post.stance !== "OPINION" ? <ConfidenceMeter confidence={known.confidence} className="mt-3 max-w-md" /> : null}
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
              <p className="mt-3 rounded-2xl bg-surface-strong bg-raised p-2 text-sm">
                Challenges the claim: <Link href={`/post/${post.challengesClaim.postId}#claim-${post.challengesClaim.id}`} className="link">“{excerpt(post.challengesClaim.text, 140)}”</Link>
              </p>
            ) : null}
            <SensitiveCover sensitive={post.sensitive && post.media.length > 0} className="mt-4">
              <Media post={post} />
            </SensitiveCover>
            {/* (a long post can be read on its own, its words larger: components/posts/reading-mode.tsx) */}
            {post.body.length >= READING_MODE_FROM ? <div className="mt-4" data-reading-hide><ReadingMode /></div> : null}
            <div className="mt-4" data-reading-body><ClaimText body={post.body} claims={post.claims} /></div>
            <TranslatePost postId={post.id} language={post.language} />
            {post.media.length === 0 && !post.poll && !post.event && !post.quoteOf && linkOf(post, siteBase().host) ? <LinkCard postId={post.id} /> : null}
            {post.event ? <EventBlock event={post.event} /> : null}
            {post.poll ? <PollBlock poll={post.poll} authorId={post.authorId} /> : null}
            <QuotedPost post={post.quoteOf} quoted={post.quoted} />
            {/* ("Respond with footage": other witnesses' angles on it, each a post of its own that quotes it) */}
            {responses.length ? (
              <section className="mt-4" aria-labelledby="angles-title" data-responses>
                <h2 id="angles-title" className="kicker">Footage in response: other angles</h2>
                <ul className="mt-2 flex gap-2 overflow-x-auto pb-1">
                  {responses.map((answer) => (
                    <li key={answer.id} className="w-28 shrink-0">
                      <Link href={`/post/${answer.id}`} className="block" title={answer.body}>
                        {answer.media[0]?.kind === "AUDIO" ? (
                          <span className="flex aspect-[3/4] items-center justify-center rounded-md border border-rule bg-surface text-sm font-semibold">Sound only</span>
                        ) : answer.media[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element -- the small picture the site makes of an upload
                          <img src={`/media/${answer.media[0].id}/small`} alt="" className="aspect-[3/4] w-full rounded-md object-cover" loading="lazy" />
                        ) : null}
                        <span className="mt-1 block truncate text-xs text-ink-soft">{answer.author.displayName || (answer.author.username ? `@${answer.author.username}` : "A reporter")}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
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
            <div className="mt-4 flex items-center justify-between border-y border-rule sm:justify-start sm:gap-8" data-reading-hide>
              {/* (its author continues it instead: a reply to its latest part, lib/posts/threads.ts) */}
              {viewer?.id === post.authorId && !post.parentId ? null : <Link href={`/new?replyTo=${post.id}`} className="action" aria-label="Reply" title="Reply" data-acts><CommentIcon /></Link>}
              {/* (on a tragedy, no like: the spec's "Context-aware reactions"; thanks instead) */}
              {heavy ? null : <LikeButton postId={post.id} likes={post._count.votes} liked={marks.liked.has(post.id)} />}
              <SaveButton postId={post.id} saved={marks.saved.has(post.id)} />
              <ShareButton look="icon" path={`/post/${post.id}`} title={post.headline || excerpt(post.body, 90)} message={`/messages/new?post=${post.id}`} status={post.status} stance={post.stance} repost={post.parentId ? undefined : { postId: post.id, authorId: post.authorId }} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2" data-reading-hide>
              {post.parentId || post.asking || viewer?.id === post.authorId ? null : (
                <form action={thankAction} data-acts>
                  <input type="hidden" name="postId" value={post.id} />
                  <button type="submit" className="button button-small" aria-pressed={thanked}>{thanked ? "Thanked" : heavy ? "Thank you for reporting" : "Thank the reporter"}</button>
                </form>
              )}
              {viewer && !post.parentId && !post.removedAt && post.status !== "FALSE" && (viewer.id === post.authorId || post.author.allowCopies) && post.media.some((file) => file.kind === "IMAGE" || file.kind === "VIDEO") ? <SaveCopyButton postId={post.id} /> : null}
              {/* (the spec: "Reply privately option when a public reply might start a pile-on") */}
              {viewer?.id === post.authorId || !post.author.username ? null : <Link href={`/messages/new?to=${encodeURIComponent(post.author.username)}`} className="button button-small button-quiet" data-acts>Reply privately</Link>}
              {viewer?.id === post.authorId && !post.parentId ? <Link href={`/new?replyTo=${latest.id}`} className="button button-small" data-acts>Add to thread</Link> : null}
              {post.parentId ? null : <Link href={`/new?quote=${post.id}`} className="button button-small" data-acts>Quote</Link>}
              {/* (another angle on it, from the camera: it quotes this post and joins its event) */}
              {post.parentId || viewer?.id === post.authorId ? null : <Link href={`/capture?answer=${post.id}`} className="button button-small" data-acts>Respond with footage</Link>}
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
                <details className="w-full" data-acts>
                  <summary className="button button-small button-quiet cursor-pointer list-none">Manage post</summary>
                  <div className="mt-2 flex flex-wrap items-center gap-2"><OwnerTools post={post} pinned={pinnedId === post.id} asked={coAuthors} /></div>
                </details>
              ) : (
                <details id="report" className="relative scroll-mt-24" open={reporting} data-acts>
                  <summary className="button button-small button-quiet list-none">Report this post</summary>
                  <div className="mt-2 w-full max-w-md rounded-2xl bg-surface p-3 sm:absolute sm:left-0 sm:z-10 sm:w-96 sm:shadow-lg">
                    {viewer ? (
                      <ReportForm postId={post.id} returnTo={returnTo} kind={asked === "misleading" ? "MISLEADING" : undefined} />
                    ) : (
                      <p className="text-sm"><SignInOrGetApp returnTo={returnTo} /> to report a post.</p>
                    )}
                  </div>
                </details>
              )}
              {/* (someone it is about, with or without an account: blur, privacy, a false claim about them, a reply) */}
              {viewer?.id === post.authorId || post.parentId ? null : <Link href={`/post/${post.id}/complaint`} className="button button-small button-quiet" data-acts>Is it about you?</Link>}
            </div>
          </>
        )}
      </article>

      {parts.length ? (
        <ol id="thread" aria-label="Thread" className="mt-4 scroll-mt-20 space-y-3 border-l-2 border-brand pl-3 sm:pl-5">
          {parts.map((part) => (
            <Reply key={part.id} post={part} now={now} viewer={viewer} helped={marks.helpful} returnTo={returnTo} revisions={revisionsOf(part.id)} label={partLabel(part.id) ?? undefined} rootAuthorId={post.authorId}>
              {null}
            </Reply>
          ))}
        </ol>
      ) : null}

      {known ? <Context post={post} known={known} viewer={viewer} /> : null}

      {!post.removedAt && post.claims.length ? (
        <section aria-labelledby="claims-title" className="mt-8 scroll-mt-20" data-reading-hide>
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

      <section aria-labelledby="discussion-title" className="mt-8" data-reading-hide>
        {post.sensitive ? <p className="mb-2 text-sm text-ink-soft" data-care>The people in this are real. Please comment with care.</p> : null}
        {post.slowSeconds ? <p className="mb-2 text-sm text-ink-soft" data-slow>Slow mode: each person can comment once in {waitWords(post.slowSeconds)}, to give everyone a moment.</p> : null}
        <h2 id="discussion-title" className="headline text-2xl">Discussion{discussion.some((reply) => !reply.removedAt) ? ` (${discussion.filter((reply) => !reply.removedAt).length})` : ""}</h2>
        {/* (no line saying how replies are ordered or that a claim can be challenged: the order shows itself, and each
            claim has its own "Challenge this claim") */}
        {discussion.length ? tree(post.id, 0) : <p className="mt-3 text-ink-soft">No replies yet.</p>}
      </section>
    </div>
  );
}
