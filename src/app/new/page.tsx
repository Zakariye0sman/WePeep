// Writing a post, or a reply (?replyTo=<post>), or a challenge to one claim (&challenge=<claim>), or a post quoting
// one (?quote=<post>).
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Composer } from "@/components/composer/composer";
import { sharedStory } from "@/lib/site/app";
import { asPlaceDelay, shownName } from "@/lib/posts/anonymous";
import { communitiesOf } from "@/lib/social/communities";
import { outletsToWriteFor } from "@/lib/accounts/teams";
import { db } from "@/lib/db";
import { excerpt } from "@/lib/site/format";
import { POST_TYPES, type PostType } from "@/lib/posts/input";
import { placeInThread } from "@/lib/posts/threads";
import { requireViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "New post" };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function NewPostPage({ searchParams }: PageProps<"/new">) {
  const query = await searchParams;
  const replyToId = one(query.replyTo);
  const challengeId = one(query.challenge);
  const askedType = one(query.type);
  const quoteId = replyToId ? undefined : one(query.quote);
  const fromPlace = replyToId ? undefined : one(query.place);
  // (from an event's page, "Add your report": the report is part of that event, lib/events)
  const incidentId = replyToId ? undefined : one(query.incident);
  // A link shared into the app from another one (app/manifest.ts): the article's address and headline, taken as plain
  // text and nothing more.
  const about = replyToId ? null : sharedStory({ link: one(query.link), title: one(query.title), text: one(query.text) });
  const story = about ? `&link=${encodeURIComponent(about.url)}&title=${encodeURIComponent(about.title)}` : "";
  const back = `/new${replyToId ? `?replyTo=${encodeURIComponent(replyToId)}${challengeId ? `&challenge=${encodeURIComponent(challengeId)}` : ""}` : `?type=${encodeURIComponent(askedType ?? "REPORT")}${story}${quoteId ? `&quote=${encodeURIComponent(quoteId)}` : ""}${fromPlace ? `&place=${encodeURIComponent(fromPlace)}` : ""}${incidentId ? `&incident=${encodeURIComponent(incidentId)}` : ""}`}`;
  const viewer = await requireViewer(back);

  let replyTo: { id: string; summary: string; thread: boolean } | null = null;
  let challenge: { claimId: string; text: string } | null = null;
  if (replyToId) {
    const parent = await db.post.findUnique({ where: { id: replyToId }, select: { id: true, authorId: true, rootId: true, headline: true, body: true, removedAt: true } });
    if (!parent || parent.removedAt) notFound();
    // (their own post, or a part of their own thread: what they write is added to the thread, lib/posts/threads.ts)
    const thread = parent.authorId === viewer.id && !challengeId && (!parent.rootId || Boolean(await placeInThread(parent)));
    replyTo = { id: parent.id, summary: parent.headline || excerpt(parent.body, 120), thread };
    if (challengeId) {
      const claim = await db.claim.findUnique({ where: { id: challengeId }, select: { id: true, text: true, postId: true } });
      // (a claim of the post being answered, or of the post that started its thread)
      if (!claim || (claim.postId !== parent.id && claim.postId !== parent.rootId)) notFound();
      challenge = { claimId: claim.id, text: claim.text };
    }
  }

  // the post quoted: still there, and a post of its own (a reply is answered, not quoted)
  let quote: { id: string; summary: string; by: string } | null = null;
  if (quoteId) {
    const quoted = await db.post.findUnique({ where: { id: quoteId }, select: { id: true, headline: true, body: true, removedAt: true, parentId: true, anonymous: true, author: { select: { username: true, displayName: true } } } });
    if (!quoted || quoted.removedAt || quoted.parentId) notFound();
    quote = { id: quoted.id, summary: quoted.headline || excerpt(quoted.body, 120), by: shownName(quoted) };
  }

  const incident = incidentId ? await db.incident.findUnique({ where: { id: incidentId }, select: { id: true, title: true, mergedIntoId: true, location: { select: { name: true } } } }) : null;

  const [places, me, asked] = await Promise.all([
    db.location.findMany({ orderBy: { name: "asc" }, take: 200, select: { name: true } }),
    db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { name: true } }, anonymousByDefault: true, placeDelayMinutes: true, officialAs: true } }),
    fromPlace ? db.location.findUnique({ where: { slug: fromPlace }, select: { name: true } }) : null,
  ]);

  return (
    <div>
      <h1 className="sr-only">{challenge ? "Challenge a claim" : replyTo?.thread ? "Add to thread" : replyTo ? "Reply" : "New post"}</h1>
      <Composer
        initialType={POST_TYPES.includes(askedType as PostType) ? (askedType as PostType) : "REPORT"}
        replyTo={replyTo}
        challenge={challenge}
        places={places.map((place) => place.name)}
        homePlace={asked?.name ?? incident?.location?.name ?? me?.homeLocation?.name ?? null}
        placeGiven={Boolean(asked?.name ?? incident?.location?.name)}
        incident={incident && !incident.mergedIntoId ? { id: incident.id, title: incident.title } : null}
        about={about}
        quote={quote}
        viewerId={viewer.id}
        safety={{ anonymous: Boolean(me?.anonymousByDefault), placeDelay: asPlaceDelay(me?.placeDelayMinutes) }}
        communities={(await communitiesOf(viewer.id)).map(({ community }) => ({ id: community.id, name: community.name }))}
        teams={await outletsToWriteFor(viewer.id)}
        community={typeof query.community === "string" ? query.community : null}
        official={Boolean(me?.officialAs)}
      />
    </div>
  );
}
