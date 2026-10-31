// Everything an event's page shows (app/events/[id]/page.tsx; lib/events/index.ts has what can be done there).
import { db } from "@/lib/db";
import { mapNews } from "@/lib/places/map-news";
import { hideWhoAndWhere, placeShown } from "@/lib/posts/anonymous";
import { cardSelect } from "@/lib/posts/queries";
import { quietFor, quietWhere } from "@/lib/moderation/mutes";
import { catchUp } from "@/lib/events";

/** An event's page, or null; `{ moved }` when it was merged into another (its page leads there). */
export async function eventPage(incidentId: string, viewerId: string | null) {
  const incident = await db.incident.findUnique({
    where: { id: incidentId },
    select: {
      id: true,
      title: true,
      serious: true,
      memorial: true,
      createdAt: true,
      updatedAt: true,
      mergedIntoId: true,
      startedById: true,
      latitude: true,
      longitude: true,
      location: { select: { slug: true, name: true } },
      startedBy: { select: { username: true, displayName: true } },
    },
  });
  if (!incident) return null;
  if (incident.mergedIntoId) return { moved: incident.mergedIntoId } as const;
  const keep = quietWhere(await quietFor(viewerId));
  const [found, notes, questions, safe, requests, sources, follow, followers, map] = await Promise.all([
    // (a report whose place is still held back is not listed yet: its event would say where it was made)
    db.post.findMany({ where: { AND: [{ incidentId, removedAt: null, parentId: null }, placeShown(), keep] }, orderBy: { createdAt: "desc" }, take: 200, select: cardSelect }),
    db.incidentNote.findMany({
      where: { incidentId, removedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, kind: true, text: true, sourceUrl: true, createdAt: true, approvedAt: true, author: { select: { username: true, displayName: true } } },
    }),
    db.incidentQuestion.findMany({
      where: { incidentId, removedAt: null },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        text: true,
        createdAt: true,
        asker: { select: { username: true, displayName: true } },
        answers: { where: { removedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, text: true, createdAt: true, authorId: true, author: { select: { username: true, displayName: true } } } },
      },
    }),
    db.safeCheck.findMany({ where: { incidentId }, select: { userId: true, createdAt: true, user: { select: { username: true, displayName: true } } } }),
    db.coverageRequest.findMany({
      where: { incidentId, closedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, text: true, createdAt: true, requesterId: true, requester: { select: { username: true, displayName: true } }, claims: { select: { userId: true, user: { select: { username: true, displayName: true } } } } },
    }),
    // ("Picked up by": the news outlets its reports, and the evidence on them, link to)
    db.source.findMany({
      where: { kind: "NEWS_OUTLET", OR: [{ links: { some: { post: { incidentId, removedAt: null } } } }, { evidence: { some: { claim: { post: { incidentId, removedAt: null } } } } }] },
      orderBy: { name: "asc" },
      take: 30,
      select: { name: true, domain: true },
    }),
    viewerId ? catchUp(viewerId, incidentId) : null,
    db.incidentFollow.count({ where: { incidentId } }),
    mapNews(300, { incidentId }),
  ]);
  // (an anonymous report shows nobody in particular: lib/posts/anonymous.ts)
  const posts = hideWhoAndWhere(found, viewerId);
  // who answered was there: they reported it (not anonymously: that would say whose it was), or said they saw one of its
  // reports (and from how near)
  const answerers = [...new Set(questions.flatMap((question) => question.answers.map((answer) => answer.authorId)))];
  const [reported, saw] = answerers.length
    ? await Promise.all([
        db.post.findMany({ where: { incidentId, authorId: { in: answerers }, removedAt: null, anonymous: false }, distinct: ["authorId"], select: { authorId: true } }),
        db.vote.findMany({ where: { kind: "CORROBORATE", userId: { in: answerers }, post: { incidentId } }, select: { userId: true, distance: true } }),
      ])
    : [[], []];
  const witnessOf = (userId: string) =>
    reported.some((one) => one.authorId === userId) ? "Reported it" : saw.some((one) => one.userId === userId && one.distance !== null && one.distance <= 300) ? "Saw it, on scene" : "Saw it";
  // the people who marked themselves safe that the viewer follows (friends and family; nobody else is shown who)
  const followed = viewerId && safe.length ? new Set((await db.follow.findMany({ where: { followerId: viewerId, userId: { in: safe.map((one) => one.userId) } }, select: { userId: true } })).map((one) => one.userId)) : new Set<string | null>();
  const videos = posts.flatMap((post) => post.media.filter((file) => file.kind === "VIDEO")).length;
  return {
    incident,
    official: posts.filter((post) => post.author.officialAs),
    reports: posts.filter((post) => !post.author.officialAs),
    known: notes.filter((note) => note.kind === "KNOWN"),
    unknown: notes.filter((note) => note.kind === "UNKNOWN"),
    background: notes.filter((note) => note.kind === "BACKGROUND" && note.approvedAt),
    support: notes.filter((note) => note.kind === "SUPPORT"),
    outcome: notes.filter((note) => note.kind === "OUTCOME"),
    pending: notes.filter((note) => note.kind === "BACKGROUND" && !note.approvedAt),
    questions: questions.map((question) => ({ ...question, answers: question.answers.map((answer) => ({ ...answer, witness: witnessOf(answer.authorId) })) })),
    safe: { count: safe.length, mine: safe.some((one) => one.userId === viewerId), friends: safe.filter((one) => followed.has(one.userId)).map((one) => one.user) },
    requests,
    pickedUpBy: sources,
    following: follow !== null,
    caughtUp: follow,
    followers,
    map,
    videos,
  } as const;
}

export type EventPage = Exclude<NonNullable<Awaited<ReturnType<typeof eventPage>>>, { moved: string }>;
