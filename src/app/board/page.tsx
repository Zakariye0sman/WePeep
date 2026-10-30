// The assignment board (the owner's spec, 29 October 2026: "Assignment board where outlets or users request coverage of
// an event"): every open "Anyone nearby?" request, the newest first, with the way to offer to cover it. Never one for
// a serious event: nobody is asked to go towards danger (lib/events).
import type { Metadata } from "next";
import Link from "next/link";

import { claimCoverageAction, closeRequestAction } from "@/app/actions";
import { getViewer } from "@/lib/accounts/session";
import { openRequests } from "@/lib/events";
import { plural, timeAgo } from "@/lib/site/format";

export const metadata: Metadata = { title: "Coverage requests" };
export const dynamic = "force-dynamic";

const name = (person: { username: string | null; displayName: string | null }) => person.displayName || (person.username ? `@${person.username}` : "Someone");

export default async function BoardPage() {
  const viewer = await getViewer();
  const requests = await openRequests();
  const now = new Date();
  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">Coverage requests</h1>
      <p className="hint mt-1">Events people have asked to be covered. Offer only if you can get there safely: never go towards danger for a report.</p>
      {requests.length ? (
        <ol className="mt-5 space-y-3">
          {requests.map((request) => (
            <li key={request.id} className="card p-4" data-request={request.id}>
              <p className="kicker">{request.incident.location?.name ?? "Event"}</p>
              <h2 className="headline mt-1 text-lg"><Link href={`/events/${request.incident.id}`} className="hover:underline">{request.incident.title}</Link></h2>
              <p className="mt-2">{request.text}</p>
              <p className="mt-1 text-sm text-ink-soft">
                Asked by {name(request.requester)} · {timeAgo(request.createdAt, now)}
                {request.claims.length ? ` · ${plural(request.claims.length, "person", "people")} offered: ${request.claims.map((claim) => name(claim.user)).join(", ")}` : ""}
              </p>
              {viewer && viewer.id !== request.requesterId && !request.claims.some((claim) => claim.userId === viewer.id) ? (
                <form action={claimCoverageAction} className="mt-3" data-acts>
                  <input type="hidden" name="requestId" value={request.id} />
                  <input type="hidden" name="returnTo" value="/board" />
                  <button type="submit" className="button button-small button-primary">I can cover this</button>
                </form>
              ) : null}
              {viewer?.id === request.requesterId ? (
                <form action={closeRequestAction} className="mt-3" data-acts>
                  <input type="hidden" name="requestId" value={request.id} />
                  <input type="hidden" name="returnTo" value="/board" />
                  <button type="submit" className="button button-small button-quiet">Close it</button>
                </form>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="card mt-5 p-6 text-ink-soft">Nobody has asked for anything to be covered just now.</p>
      )}
    </div>
  );
}
