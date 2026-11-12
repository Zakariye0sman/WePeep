// Ask nearby (the owner, 5 November 2026, from the review of what the app had twice over: "Merge /ask and /board into one
// 'Requests' place"; named Ask nearby on 6 November 2026, apart from the requests in Messages, which are messages from
// people one does not follow): the two ways of asking the people near a place for something, on one page.
//   - "What's happening?" (the owner's spec, 29 October 2026: "ask about sirens, helicopters or a crowd near you, and
//     people nearby answer"): a question to the people near a place. It is posted there, not as a report, so it has no
//     label and is not carried in Breaking; those who asked to hear from that place are told
//     (lib/notifications/nearby.ts), and they answer under it.
//   - Coverage requests (the spec: "Assignment board where outlets or users request coverage of an event"): every open
//     "Anyone nearby?" request, the newest first, with the way to offer to cover it. Never one for a serious event:
//     nobody is asked to go towards danger (lib/events). A request is made on its event's page.
// In the app only, as writing a post is.
import type { Metadata } from "next";
import Link from "next/link";

import { askAction, claimCoverageAction, closeRequestAction } from "@/app/actions";
import { PlaceField } from "@/components/accounts/place-field";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { getViewer } from "@/lib/accounts/session";
import { openRequests } from "@/lib/events";
import { knownPlaceNames } from "@/lib/places/home";
import { LIMITS } from "@/lib/posts/input";
import { plural, timeAgo } from "@/lib/site/format";

export const metadata: Metadata = { title: "Ask nearby" };
export const dynamic = "force-dynamic";

const name = (person: { username: string | null; displayName: string | null }) => person.displayName || (person.username ? `@${person.username}` : "Someone");

export default async function RequestsPage({ searchParams }: PageProps<"/requests">) {
  // (?place=: asked from a spot held on the map, components/maps/news-map.tsx: the town or neighbourhood it is in)
  const asked = (await searchParams).place;
  const fromMap = (Array.isArray(asked) ? asked[0] : asked)?.trim().slice(0, 80) ?? "";
  const viewer = await getViewer();
  const [me, places, requests] = await Promise.all([
    viewer ? db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { name: true } } } }) : null,
    viewer ? knownPlaceNames() : [],
    openRequests(),
  ]);
  const now = new Date();
  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">Ask nearby</h1>

      <section id="ask" aria-labelledby="ask-title" className="mt-6 max-w-xl scroll-mt-20">
        <h2 id="ask-title" className="headline text-xl">What&apos;s happening?</h2>
        <p className="mt-1 text-ink-soft">Heard sirens, or seen a helicopter or a crowd? Ask the people near you. It is a question, not a report: it has no label.</p>
        {viewer ? (
          <ActionForm action={askAction} submitLabel="Ask" className="mt-4 space-y-4">
            <div>
              <label htmlFor="ask-question" className="label">Your question</label>
              <input id="ask-question" name="question" required maxLength={LIMITS.headline} placeholder="Why are there so many sirens on the high street?" className="field" />
            </div>
            <div>
              <label htmlFor="ask-details" className="label">Anything else? (optional)</label>
              <textarea id="ask-details" name="details" rows={3} maxLength={2000} className="field" />
            </div>
            <PlaceField id="ask-place" label="Where?" places={places} defaultValue={fromMap || me?.homeLocation?.name || ""} hint="A town, city or neighbourhood: the people who asked to hear from it are told." />
            <p className="hint">If you are in danger, call the emergency services first.</p>
          </ActionForm>
        ) : (
          <p className="mt-3"><Link href={`/signin?callbackUrl=${encodeURIComponent("/requests")}`} className="button button-primary">Sign in to ask</Link></p>
        )}
      </section>

      <section id="coverage" aria-labelledby="coverage-title" className="mt-8 scroll-mt-20">
        <h2 id="coverage-title" className="headline text-xl">Coverage requests</h2>
        <p className="hint mt-1">Events people have asked to be covered. Offer only if you can get there safely: never go towards danger for a report.</p>
        {requests.length ? (
          <ol className="mt-4 space-y-3">
            {requests.map((request) => (
              <li key={request.id} className="card p-4" data-request={request.id}>
                <p className="kicker">{request.incident.location?.name ?? "Event"}</p>
                <h3 className="headline mt-1 text-lg"><Link href={`/events/${request.incident.id}`} className="hover:underline">{request.incident.title}</Link></h3>
                <p className="mt-2">{request.text}</p>
                <p className="mt-1 text-sm text-ink-soft">
                  Asked by {name(request.requester)} · {timeAgo(request.createdAt, now)}
                  {request.claims.length ? ` · ${plural(request.claims.length, "person", "people")} offered: ${request.claims.map((claim) => name(claim.user)).join(", ")}` : ""}
                </p>
                {viewer && viewer.id !== request.requesterId && !request.claims.some((claim) => claim.userId === viewer.id) ? (
                  <form action={claimCoverageAction} className="mt-3" data-acts>
                    <input type="hidden" name="requestId" value={request.id} />
                    <input type="hidden" name="returnTo" value="/requests#coverage" />
                    <button type="submit" className="button button-small button-primary">I can cover this</button>
                  </form>
                ) : null}
                {viewer?.id === request.requesterId ? (
                  <form action={closeRequestAction} className="mt-3" data-acts>
                    <input type="hidden" name="requestId" value={request.id} />
                    <input type="hidden" name="returnTo" value="/requests#coverage" />
                    <button type="submit" className="button button-small button-quiet">Close it</button>
                  </form>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="card mt-4 p-6 text-ink-soft">Nobody has asked for anything to be covered just now.</p>
        )}
      </section>
    </div>
  );
}
