// An event's page (the owner's spec, 29 October 2026: "Event pages combining all coverage of one incident in a
// timeline"; lib/events). From the top: what it is and where; "Since you last checked", for someone following it; the
// "What we know / What we don't" card; its map, opened in replay; the angles of it filmed, together; official responses;
// every report of it, newest first; who picked it up; background; questions to the people who were there; on a serious
// event, "Mark yourself safe"; otherwise "Anyone nearby?". Verifiers and moderators keep it in order at the foot.
import { serverT } from "@/lib/site/i18n-server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";

import {
  answerQuestionAction,
  approveEventNoteAction,
  askQuestionAction,
  claimCoverageAction,
  closeRequestAction,
  eventNoteAction,
  followEventAction,
  mergeEventsAction,
  removeEventNoteAction,
  requestCoverageAction,
  safeAction,
  seriousAction,
  memorialAction,
} from "@/app/actions";
import { AnglesFold } from "@/components/events/angles-fold";
import { NewsMap } from "@/components/maps/news-map";
import { startView } from "@/lib/places/news-map";
import { PostList } from "@/components/posts/post-card";
import { ShareButton } from "@/components/posts/share-button";
import { ActionForm } from "@/components/shell/action-form";
import { SignInOrGetApp } from "@/components/shell/app-only";
import { getViewer } from "@/lib/accounts/session";
import { db } from "@/lib/db";
import { ANSWER_MAX, NOTE_MAX, QUESTION_MAX, REQUEST_MAX, eventsFor } from "@/lib/events";
import { anglesOf } from "@/lib/events/angles";
import { eventPage, type EventPage } from "@/lib/events/page";
import { savedAmong } from "@/lib/posts/saves";
import { viewerVerifies } from "@/lib/posts/verification";
import { excerpt, fullDate, plural, timeAgo } from "@/lib/site/format";
import { shareMeta } from "@/lib/site/share";
import { hostOf } from "@/lib/site/text";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/events/[id]">): Promise<Metadata> {
  const { id } = await params;
  const incident = await db.incident.findUnique({ where: { id }, select: { title: true } });
  return incident ? shareMeta({ title: incident.title, description: "Every report of it, what is known and what is not, on WePeep." }) : { title: "Event" };
}

const name = (person: { username: string | null; displayName: string | null }) => person.displayName || (person.username ? `@${person.username}` : "Someone");

type Note = EventPage["known"][number];

/** One note on the card: its words, its source, and (for those who may) taking it off. */
function NoteItem({ note, returnTo, editable }: { note: Note; returnTo: string; editable: boolean }) {
  return (
    <li className="text-sm">
      {note.text}
      {note.sourceUrl ? (
        <>
          {" "}
          <a href={note.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="link">({hostOf(note.sourceUrl) || "source"})</a>
        </>
      ) : null}
      {editable ? (
        <form action={removeEventNoteAction} className="inline">
          <input type="hidden" name="noteId" value={note.id} />
          <input type="hidden" name="returnTo" value={returnTo} />
          <button type="submit" className="ml-2 text-xs font-semibold text-ink-soft underline">Take off</button>
        </form>
      ) : null}
    </li>
  );
}

function NoteForm({ incidentId, kind, label }: { incidentId: string; kind: "KNOWN" | "UNKNOWN" | "BACKGROUND" | "SUPPORT" | "OUTCOME"; label: string }) {
  return (
    <details className="mt-2" data-acts>
      <summary className="cursor-pointer text-sm font-semibold text-brand-ink">{label}</summary>
      <ActionForm action={eventNoteAction} submitLabel="Add" className="mt-2 space-y-2" submitClassName="button button-small button-primary">
        <input type="hidden" name="incidentId" value={incidentId} />
        <input type="hidden" name="kind" value={kind} />
        <label className="sr-only" htmlFor={`note-${kind}`}>{label}</label>
        <textarea id={`note-${kind}`} name="text" required maxLength={NOTE_MAX} rows={2} className="field text-sm" />
        <label className="sr-only" htmlFor={`source-${kind}`}>A link to a source (optional)</label>
        <input id={`source-${kind}`} name="sourceUrl" type="url" placeholder="A link to a source (optional)" className="field text-sm" />
      </ActionForm>
    </details>
  );
}

export default async function EventPageView({ params }: PageProps<"/events/[id]">) {
  const t = await serverT();
  const { id } = await params;
  const viewer = await getViewer();
  const page = await eventPage(id, viewer?.id ?? null);
  if (!page) notFound();
  if ("moved" in page) permanentRedirect(`/events/${page.moved}`);
  const { incident } = page;
  // (every video of it on one clock, folded on this page: components/events/angles-fold.tsx)
  const angles = page.videos >= 2 ? await anglesOf(incident.id) : [];
  const here = `/events/${incident.id}`;
  const now = new Date();
  const verifies = await viewerVerifies(viewer);
  const moderates = viewer?.role === "MODERATOR" || viewer?.role === "ADMIN";
  const mayCard = Boolean(verifies) || viewer?.id === incident.startedById;
  const saved = await savedAmong(viewer?.id, [...page.official, ...page.reports].map((post) => post.id));
  const others = verifies ? (await eventsFor({ locationId: null }, now)).filter((one) => one.id !== incident.id) : [];
  const center = incident.latitude !== null && incident.longitude !== null ? { latitude: incident.latitude, longitude: incident.longitude } : null;
  const caught = page.caughtUp && (page.caughtUp.posts.length || page.caughtUp.notes || page.caughtUp.verdicts) ? page.caughtUp : null;

  return (
    // (an event can be a tragedy or an emergency: no Peeper on it, lib/peeper.ts)
    <div className="max-w-3xl" data-serious>
      <p className="kicker flex flex-wrap items-center gap-2">
        Event
        {incident.serious ? <span data-heavy className="rounded-full bg-[color:var(--breaking)] px-2 py-1 text-xs font-bold normal-case tracking-normal text-white">Serious: people may be in danger</span> : null}
      </p>
      <h1 className="headline mt-2 text-3xl sm:text-4xl">{incident.title}</h1>
      <p className="mt-2 text-sm text-ink-soft">
        {incident.location ? <><Link href={`/discover/${incident.location.slug}`} className="hover:underline">{incident.location.name}</Link> · </> : null}
        {plural(page.official.length + page.reports.length, "report")} · last added{" "}
        <time dateTime={incident.updatedAt.toISOString()} title={fullDate(incident.updatedAt)}>{timeAgo(incident.updatedAt, now)}</time>
        {page.followers ? ` · ${plural(page.followers, "follower")}` : ""}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {viewer ? (
          <form action={followEventAction} data-acts>
            <input type="hidden" name="incidentId" value={incident.id} />
            <button type="submit" className={`button button-small ${page.following ? "" : "button-primary"}`} aria-pressed={page.following}>{page.following ? "Following" : "Follow this event"}</button>
          </form>
        ) : null}
        <Link href={`/new?incident=${incident.id}`} className="button button-small" data-acts>Add your report</Link>
        <ShareButton path={here} title={incident.title} message={`/messages/new?url=${encodeURIComponent(here)}&title=${encodeURIComponent(incident.title)}`} />
      </div>

      {/* (for a follower: what is new since they last opened it; then it counts as seen) */}
      {caught ? (
        <section aria-label="Since you last checked" className="mt-6 rounded-lg border-l-4 border-brand bg-surface p-3 text-sm" data-catch-up>
          <p className="font-semibold">Since you last checked ({timeAgo(caught.since, now)})</p>
          <ul className="mt-1 list-disc pl-6">
            {caught.posts.length ? <li>{plural(caught.posts.length, "new report")}: {caught.posts.map((post, at) => <span key={post.id}>{at ? "; " : ""}<Link href={`/post/${post.id}`} className="link">{post.headline || excerpt(post.body, 60)}</Link></span>)}</li> : null}
            {caught.notes ? <li>{plural(caught.notes, "new note")} on what is known</li> : null}
            {caught.verdicts ? <li>{plural(caught.verdicts, "verifier's decision", "verifiers' decisions")} on its reports</li> : null}
          </ul>
        </section>
      ) : null}

      {/* "What we know / What we don't" */}
      {/* (never ask anyone to go toward it: the spec's danger-zone rules) */}
      {incident.serious ? <p className="mt-4 rounded-lg border-2 border-[color:var(--breaking)] p-3 font-semibold" data-stay-safe>Stay safe. Do not go toward this to report it: follow what the emergency services say.</p> : null}
      {incident.memorial ? <p className="mt-4 rounded-2xl bg-surface p-3 text-ink-soft" data-memorial>People died in this. This page is kept quiet, out of respect for them and for those who loved them.</p> : null}

      {/* (help for those affected, from curators alone) */}
      {page.support.length || verifies ? (
        <section aria-labelledby="support-title" className="card mt-6 p-4" data-support>
          <h2 id="support-title" className="font-semibold">If you need help</h2>
          {page.support.length ? <ul className="mt-2 list-disc space-y-1 pl-6">{page.support.map((note) => <NoteItem key={note.id} note={note} returnTo={here} editable={Boolean(verifies)} />)}</ul> : <p className="mt-1 text-sm text-ink-soft">Nothing yet.</p>}
          {verifies ? <NoteForm incidentId={incident.id} kind="SUPPORT" label="Add where to get help" /> : null}
        </section>
      ) : null}

      <section aria-labelledby="known-title" className="card mt-6 grid gap-4 p-4 sm:grid-cols-2" data-known>
        <div>
          <h2 id="known-title" className="font-semibold">What we know</h2>
          {page.known.length ? <ul className="mt-2 list-disc space-y-1 pl-6">{page.known.map((note) => <NoteItem key={note.id} note={note} returnTo={here} editable={mayCard} />)}</ul> : <p className="mt-2 text-sm text-ink-soft">Nothing is confirmed yet.</p>}
          {mayCard ? <NoteForm incidentId={incident.id} kind="KNOWN" label="Add what is known" /> : null}
        </div>
        <div>
          <h2 className="font-semibold">What we don&apos;t know yet</h2>
          {page.unknown.length ? <ul className="mt-2 list-disc space-y-1 pl-6">{page.unknown.map((note) => <NoteItem key={note.id} note={note} returnTo={here} editable={mayCard} />)}</ul> : <p className="mt-2 text-sm text-ink-soft">Nothing is listed yet.</p>}
          {mayCard ? <NoteForm incidentId={incident.id} kind="UNKNOWN" label="Add an open question" /> : null}
        </div>
      </section>

      {/* its map, in event mode: its reports alone, numbered, inside its outline, with its timeline to drag through */}
      {page.map.length ? (
        <section aria-label="Map" className="mt-6">
          <NewsMap label={`Map of ${incident.title}`} start={startView(page.map, center)} event={{ id: incident.id, title: incident.title }} />
        </section>
      ) : null}

      {angles.length >= 2 ? <AnglesFold angles={angles} /> : null}

      {page.official.length ? (
        <section aria-labelledby="official-title" className="mt-8">
          <h2 id="official-title" className="headline text-2xl">Official responses</h2>
          <p className="hint mt-1">From the official accounts of the police, fire services and other public bodies.</p>
          <div className="mt-3"><PostList posts={page.official} now={now} saved={saved} empty={null} /></div>
        </section>
      ) : null}

      <section aria-labelledby="timeline-title" className="mt-8">
        <h2 id="timeline-title" className="headline text-2xl">Every report, newest first</h2>
        <div className="mt-3"><PostList posts={page.reports} now={now} saved={saved} empty={t("No reports of this event yet. Add yours if you were there.")} /></div>
      </section>

      {page.pickedUpBy.length ? (
        <section aria-labelledby="picked-title" className="mt-8">
          <h2 id="picked-title" className="headline text-2xl">Picked up by</h2>
          <p className="mt-2">{page.pickedUpBy.map((source) => source.name).join(", ")}</p>
          <p className="hint mt-1">The news outlets its reports, and the evidence on them, link to.</p>
        </section>
      ) : null}

      {/* (the spec's "What happened next": recoveries and outcomes, as they come) */}
      {page.outcome.length || mayCard ? (
        <section aria-labelledby="outcome-title" className="mt-8" data-outcome>
          <h2 id="outcome-title" className="headline text-2xl">What happened next</h2>
          {page.outcome.length ? <ul className="mt-2 list-disc space-y-1 pl-6">{page.outcome.map((note) => <NoteItem key={note.id} note={note} returnTo={here} editable={mayCard} />)}</ul> : <p className="mt-1 text-sm text-ink-soft">Nothing yet.</p>}
          {mayCard ? <NoteForm incidentId={incident.id} kind="OUTCOME" label="Add what happened next" /> : null}
        </section>
      ) : null}

      {page.background.length || page.pending.length || verifies ? (
        <section aria-labelledby="background-title" className="mt-8">
          <h2 id="background-title" className="headline text-2xl">Background</h2>
          {page.background.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-6">{page.background.map((note) => <NoteItem key={note.id} note={note} returnTo={here} editable={moderates} />)}</ul>
          ) : (
            <p className="mt-2 text-sm text-ink-soft">None yet.</p>
          )}
          <p className="hint mt-1">Added by trusted contributors, and shown once a moderator has checked it.</p>
          {moderates && page.pending.length ? (
            <div className="mt-3 rounded-2xl bg-surface p-3">
              <p className="text-sm font-semibold">Waiting for a moderator</p>
              <ul className="mt-2 space-y-2">
                {page.pending.map((note) => (
                  <li key={note.id} className="text-sm">
                    {note.text} <span className="text-ink-soft">({name(note.author)})</span>
                    <form action={approveEventNoteAction} className="ml-2 inline">
                      <input type="hidden" name="noteId" value={note.id} />
                      <input type="hidden" name="returnTo" value={here} />
                      <button type="submit" className="text-xs font-semibold underline">Approve</button>
                    </form>
                    <form action={removeEventNoteAction} className="ml-2 inline">
                      <input type="hidden" name="noteId" value={note.id} />
                      <input type="hidden" name="returnTo" value={here} />
                      <button type="submit" className="text-xs font-semibold underline">Turn down</button>
                    </form>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {verifies ? <NoteForm incidentId={incident.id} kind="BACKGROUND" label="Add background" /> : null}
        </section>
      ) : null}

      {/* "Ask a witness": answered in public by the people who reported it or saw it */}
      <section id="questions" aria-labelledby="questions-title" className="mt-8 scroll-mt-20">
        <h2 id="questions-title" className="headline text-2xl">Ask a witness</h2>
        <p className="hint mt-1">Questions anyone may ask, answered by people who were there: who reported it, or said they saw it.</p>
        {viewer ? (
          <ActionForm action={askQuestionAction} submitLabel="Ask" className="mt-3 space-y-2" submitClassName="button button-small button-primary">
            <input type="hidden" name="incidentId" value={incident.id} />
            <label htmlFor="question" className="sr-only">Your question</label>
            <textarea id="question" name="text" required maxLength={QUESTION_MAX} rows={2} className="field" placeholder="What would you like to ask the people who were there?" />
          </ActionForm>
        ) : (
          <p className="mt-2 text-sm" data-acts><SignInOrGetApp returnTo={`${here}#questions`} /> to ask.</p>
        )}
        {page.questions.length ? (
          <ol className="mt-4 space-y-4">
            {page.questions.map((question) => (
              <li key={question.id} className="rounded-2xl bg-surface p-3" data-question={question.id}>
                <p className="font-semibold">{question.text}</p>
                <p className="text-xs text-ink-soft">{name(question.asker)} · {timeAgo(question.createdAt, now)}</p>
                {question.answers.length ? (
                  <ul className="mt-2 space-y-2 border-l-2 border-rule pl-3">
                    {question.answers.map((answer) => (
                      <li key={answer.id} className="text-sm">
                        <p>{answer.text}</p>
                        <p className="text-xs text-ink-soft">{name(answer.author)} · <strong className="font-semibold">{answer.witness}</strong> · {timeAgo(answer.createdAt, now)}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {viewer ? (
                  <details className="mt-2" data-acts>
                    <summary className="cursor-pointer text-sm font-semibold text-brand-ink">Answer, if you were there</summary>
                    <ActionForm action={answerQuestionAction} submitLabel="Answer" className="mt-2 space-y-2" submitClassName="button button-small button-primary">
                      <input type="hidden" name="questionId" value={question.id} />
                      <input type="hidden" name="returnTo" value={`${here}#questions`} />
                      <textarea name="text" required maxLength={ANSWER_MAX} rows={2} className="field text-sm" aria-label="Your answer" />
                    </ActionForm>
                  </details>
                ) : null}
              </li>
            ))}
          </ol>
        ) : null}
      </section>

      {incident.serious ? (
        <section aria-labelledby="safe-title" className="mt-8 rounded-lg border-2 border-[color:var(--breaking)] p-4">
          <h2 id="safe-title" className="headline text-2xl">Are you safe?</h2>
          <p className="mt-1 text-sm">If you were near this, you can tell the people you know. The people who follow you see it, and those you follow back are told.</p>
          {viewer ? (
            <form action={safeAction} className="mt-3" data-acts>
              <input type="hidden" name="incidentId" value={incident.id} />
              <button type="submit" className={`button ${page.safe.mine ? "" : "button-primary"}`} aria-pressed={page.safe.mine}>{page.safe.mine ? "You marked yourself safe: take it back" : "Mark yourself safe"}</button>
            </form>
          ) : null}
          {page.safe.friends.length ? <p className="mt-3 text-sm">Marked safe, among people you follow: {page.safe.friends.map(name).join(", ")}.</p> : null}
          {page.safe.count ? <p className="hint mt-1">{plural(page.safe.count, "person has", "people have")} marked themselves safe.</p> : null}
        </section>
      ) : incident.memorial ? null : (
        <section aria-labelledby="nearby-title" className="mt-8">
          <h2 id="nearby-title" className="headline text-2xl">Anyone nearby?</h2>
          <p className="hint mt-1">Ask for it to be covered: the request goes on <Link href="/requests#coverage" className="link">Ask nearby</Link>, and to people near it who asked to be told. Never go towards danger for a report.</p>
          {page.requests.length ? (
            <ul className="mt-3 space-y-3">
              {page.requests.map((request) => (
                <li key={request.id} className="rounded-2xl bg-surface p-3 text-sm">
                  <p>{request.text}</p>
                  <p className="text-xs text-ink-soft">{name(request.requester)} · {timeAgo(request.createdAt, now)}{request.claims.length ? ` · ${plural(request.claims.length, "person", "people")} offered to cover it` : ""}</p>
                  {viewer && viewer.id !== request.requesterId && !request.claims.some((claim) => claim.userId === viewer.id) ? (
                    <form action={claimCoverageAction} className="mt-2" data-acts>
                      <input type="hidden" name="requestId" value={request.id} />
                      <input type="hidden" name="returnTo" value={here} />
                      <button type="submit" className="button button-small">I can cover this</button>
                    </form>
                  ) : null}
                  {viewer?.id === request.requesterId ? (
                    <form action={closeRequestAction} className="mt-2" data-acts>
                      <input type="hidden" name="requestId" value={request.id} />
                      <input type="hidden" name="returnTo" value={here} />
                      <button type="submit" className="button button-small button-quiet">Close it</button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {viewer ? (
            <details className="mt-3" data-acts>
              <summary className="cursor-pointer text-sm font-semibold text-brand-ink">Ask for it to be covered</summary>
              <ActionForm action={requestCoverageAction} submitLabel="Ask people nearby" className="mt-2 space-y-2" submitClassName="button button-small button-primary">
                <input type="hidden" name="incidentId" value={incident.id} />
                <textarea name="text" required maxLength={REQUEST_MAX} rows={2} className="field text-sm" aria-label="What would you like covered?" placeholder="What would you like covered?" />
              </ActionForm>
            </details>
          ) : null}
        </section>
      )}

      {verifies ? (
        <details className="mt-8 rounded-2xl bg-surface p-3" data-acts>
          <summary className="cursor-pointer font-semibold">Keep this event in order</summary>
          <form action={seriousAction} className="mt-3">
            <input type="hidden" name="incidentId" value={incident.id} />
            <input type="hidden" name="serious" value={incident.serious ? "no" : "yes"} />
            <button type="submit" className="button button-small">{incident.serious ? "It is not serious" : "It is serious: people may be in danger"}</button>
          </form>
          <form action={memorialAction} className="mt-2">
            <input type="hidden" name="incidentId" value={incident.id} />
            <input type="hidden" name="memorial" value={incident.memorial ? "no" : "yes"} />
            <button type="submit" className="button button-small">{incident.memorial ? "Take it out of memorial mode" : "Memorial mode: people died"}</button>
          </form>
          {others.length ? (
            <ActionForm action={mergeEventsAction} submitLabel="Merge" className="mt-3 space-y-2" submitClassName="button button-small">
              <input type="hidden" name="incidentId" value={incident.id} />
              <label htmlFor="merge-into" className="label">It is the same as</label>
              <select id="merge-into" name="intoId" className="field" required>
                {others.map((one) => <option key={one.id} value={one.id}>{one.title}{one.location ? ` (${one.location.name})` : ""}</option>)}
              </select>
            </ActionForm>
          ) : null}
          <p className="hint mt-2">A report that is not of this event is taken out of it from the report&apos;s own page.</p>
        </details>
      ) : null}
    </div>
  );
}
