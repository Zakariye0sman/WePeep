// Publishing posts with claims and evidence, against a real (temporary) database: the badge each claim gets, the
// visibility each post gets, what a challenge does, and what is refused. Places, people and outlets are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { refreshPostScore } = await import("@/lib/claims/refresh");
const { NO_CLAIMS_SCORE, WIDE_FEED_THRESHOLD } = await import("@/lib/posts/ranking");

let ana: string, ben: string, cara: string;
beforeAll(async () => {
  const make = (name: string) => db.user.create({ data: { email: `${name}@example.test`, username: name }, select: { id: true } });
  [ana, ben, cara] = (await Promise.all([make("ana_reports"), make("ben_watches"), make("cara_checks")])).map((user) => user.id);
});

const BODY = "The Marlow Road bridge was closed at six this morning. Barriers are up on both sides. I think the council has known for months.";
/** Where a sentence of BODY sits. */
const span = (sentence: string) => ({ start: BODY.indexOf(sentence), end: BODY.indexOf(sentence) + sentence.length });
const CLOSED = "The Marlow Road bridge was closed at six this morning.";
const KNOWN = "I think the council has known for months.";
const link = (url: string, type: string = "NEWS_ARTICLE") => ({ type, url });

let reports = 0;
/** (Each report has its own headline: the same words posted again and again by one person are refused, lib/moderation/spam.ts.) */
async function report(claims: unknown[], extra: Record<string, unknown> = {}, author = ana) {
  reports += 1;
  const { id } = await createPost(author, { type: "REPORT", headline: `Marlow Road bridge closed (report ${reports})`, body: BODY, place: "Ashby Vale", claims, ...extra });
  return db.post.findUniqueOrThrow({ where: { id }, include: { claims: { orderBy: { position: "asc" }, include: { evidence: true, counterEvidence: true } }, location: true } });
}

describe("a report with claims", () => {
  it("gives each claim the badge its evidence earns, and the post a score from its claims", async () => {
    const post = await report([
      { ...span(CLOSED), evidence: [link("https://www.valegazette.example/news/bridge-closed"), link("https://council.ashbyvale.example/notices/114", "OFFICIAL_RECORD")] },
      { ...span(KNOWN), evidence: [] },
    ]);
    expect(post.claims.map((claim) => [claim.text, claim.status])).toEqual([[CLOSED, "CORROBORATED"], [KNOWN, "UNSUPPORTED"]]);
    expect(post.claims[0].independentSourceCount).toBe(2);
    expect(post.claims[0].statusReason).toMatch(/2 independent sources/);
    expect(BODY.slice(post.claims[0].startOffset, post.claims[0].endOffset)).toBe(CLOSED);
    // the average of a corroborated claim and an unsupported one
    expect(post.visibilityScore).toBeGreaterThan(WIDE_FEED_THRESHOLD);
    expect(post.visibilityScore).toBeLessThan(0.75);
    expect(post.rankedAt).not.toBeNull();
  });

  it("names a link's source by its site, once, however many times it is cited", async () => {
    await report([{ ...span(CLOSED), evidence: [link("https://www.valegazette.example/a"), link("https://valegazette.example/b")] }]);
    const sources = await db.source.findMany({ where: { domain: "valegazette.example" } });
    expect(sources).toHaveLength(1);
    expect(await db.source.count({ where: { domain: { contains: "www." } } })).toBe(0);
  });

  it("does not call a claim corroborated by two links to the same site", async () => {
    const post = await report([{ ...span(CLOSED), evidence: [link("https://morningpost.example/1"), link("https://morningpost.example/2")] }]);
    expect([post.claims[0].status, post.claims[0].independentSourceCount]).toEqual(["SUPPORTED", 1]);
  });

  it("does not call a claim corroborated by two outlets with the same owner", async () => {
    const group = await db.sourceGroup.create({ data: { name: "Northfield Media (owner)", kind: "OWNER" } });
    for (const domain of ["northfield-herald.example", "northfield-echo.example"]) {
      await db.source.create({ data: { domain, name: domain, kind: "NEWS_OUTLET", groupId: group.id } });
    }
    const post = await report([{ ...span(CLOSED), evidence: [link("https://northfield-herald.example/x"), link("https://northfield-echo.example/y")] }]);
    expect([post.claims[0].status, post.claims[0].independentSourceCount]).toEqual(["SUPPORTED", 1]);
    const third = await report([{ ...span(CLOSED), evidence: [link("https://northfield-herald.example/x"), link("https://northfield-echo.example/y"), link("https://independent-wire.example/z")] }]);
    expect([third.claims[0].status, third.claims[0].independentSourceCount]).toEqual(["CORROBORATED", 2]);
  });

  it("never counts an opinion piece as support", async () => {
    const post = await report([{ ...span(KNOWN), evidence: [link("https://valegazette.example/opinion/they-knew", "OPINION"), link("https://morningpost.example/comment/9", "OPINION")] }]);
    expect(post.claims[0].status).toBe("UNSUPPORTED");
    expect(post.visibilityScore).toBeLessThan(WIDE_FEED_THRESHOLD);
  });

  it("queues one analysis per claim, and not again for the same evidence", async () => {
    const before = await db.job.count({ where: { type: "factcheck.claim" } });
    const post = await report([{ ...span(CLOSED), evidence: [link("https://valegazette.example/again")] }, { ...span(KNOWN) }]);
    const jobs = await db.job.findMany({ where: { type: "factcheck.claim" }, orderBy: { createdAt: "asc" } });
    expect(jobs.length - before).toBe(2);
    const queuedFor = jobs.slice(-2).map((job) => (job.payload as { claimId: string }).claimId).sort();
    expect(queuedFor).toEqual(post.claims.map((claim) => claim.id).sort());
    expect(new Set(jobs.map((job) => job.dedupeKey)).size).toBe(jobs.length);
  });

  it("gives a post with no marked claims a low fixed score", async () => {
    const post = await report([]);
    expect(post.visibilityScore).toBe(NO_CLAIMS_SCORE);
  });
});

describe("where a report is from", () => {
  it("is the town by default, and an exact position only when the reporter gave one", async () => {
    const byTown = await report([]);
    expect([byTown.location?.slug, byTown.location?.name]).toEqual(["ashby-vale", "Ashby Vale"]);
    expect([byTown.preciseLocationOptIn, byTown.preciseLatitude, byTown.preciseLongitude]).toEqual([false, null, null]);
    const exact = await report([], { precise: { latitude: 12.5, longitude: -7.25 } });
    expect([exact.preciseLocationOptIn, exact.preciseLatitude, exact.preciseLongitude]).toEqual([true, 12.5, -7.25]);
    expect(await db.location.count({ where: { slug: "ashby-vale" } })).toBe(1);
  });

  it("records when it happened apart from when it was posted", async () => {
    const happened = new Date(Date.now() - 3 * 3_600_000);
    const post = await report([], { eventAt: happened.toISOString() });
    expect(post.eventAt?.getTime()).toBe(happened.getTime());
    expect(post.createdAt.getTime()).toBeGreaterThan(happened.getTime());
  });
});

describe("challenging a claim", () => {
  it("attaches counter-evidence to that one claim, changes its badge and lowers the post it is in", async () => {
    const original = await report([{ ...span(CLOSED), evidence: [link("https://valegazette.example/closed"), link("https://morningpost.example/closed")] }]);
    const claim = original.claims[0];
    expect(claim.status).toBe("CORROBORATED");

    const reply = await createPost(ben, {
      type: "DEBATE",
      body: "The bridge was open when I crossed it at seven. Here is the traffic camera record.",
      parentId: original.id,
      challenge: { claimId: claim.id, explanation: "The camera log shows vehicles crossing at 07:02.", evidence: [link("https://roads.ashbyvale.example/cameras/marlow/log", "OFFICIAL_RECORD")] },
    });
    const after = await db.claim.findUniqueOrThrow({ where: { id: claim.id }, include: { counterEvidence: true, post: true } });
    expect(after.status).toBe("DISPUTED");
    expect(after.counterEvidence).toHaveLength(1);
    expect([after.counterEvidence[0].submittedById, after.counterEvidence[0].explanation]).toEqual([ben, "The camera log shows vehicles crossing at 07:02."]);
    expect(after.post.visibilityScore).toBeLessThan(original.visibilityScore);
    const stored = await db.post.findUniqueOrThrow({ where: { id: reply.id } });
    expect([stored.parentId, stored.rootId, stored.challengesClaimId]).toEqual([original.id, original.id, claim.id]);
    // the original is still there, in full: a challenge never removes anything
    expect(await db.post.count({ where: { id: original.id, removedAt: null } })).toBe(1);
  });

  it("marks a claim contradicted when two independent sources are against it and none is for it", async () => {
    const original = await report([{ ...span(KNOWN) }]);
    for (const [who, url] of [[ben, "https://council.ashbyvale.example/minutes/2031-04"], [cara, "https://valegazette.example/timeline"]] as const) {
      await createPost(who, { type: "DEBATE", body: "The record shows otherwise.", parentId: original.id, challenge: { claimId: original.claims[0].id, explanation: "First reported last week.", evidence: [link(url, "OFFICIAL_RECORD")] } });
    }
    const after = await db.claim.findUniqueOrThrow({ where: { id: original.claims[0].id }, include: { post: true } });
    expect(after.status).toBe("CONTRADICTED");
    expect(after.post.visibilityScore).toBe(0);
  });

  it("keeps a thread together: a reply to a reply has the same root", async () => {
    const original = await report([]);
    const first = await createPost(ben, { type: "DEBATE", body: "A first reply.", parentId: original.id });
    const second = await createPost(cara, { type: "DEBATE", body: "A reply to the reply.", parentId: first.id });
    const stored = await db.post.findUniqueOrThrow({ where: { id: second.id } });
    expect([stored.parentId, stored.rootId]).toEqual([first.id, original.id]);
  });
});

describe("engagement and votes", () => {
  it("does not move a post however many likes it has", async () => {
    const post = await report([{ ...span(CLOSED), evidence: [link("https://valegazette.example/liked")] }]);
    const fans = await Promise.all(Array.from({ length: 12 }, (_, i) => db.user.create({ data: { email: `fan${i}-${post.id}@example.test` }, select: { id: true } })));
    await db.vote.createMany({ data: fans.map((fan) => ({ userId: fan.id, kind: "LIKE" as const, postId: post.id })) });
    expect(await refreshPostScore(post.id)).toBe(post.visibilityScore);
  });

  it("lets helpful-evidence votes nudge a post, a little", async () => {
    const post = await report([{ ...span(CLOSED), evidence: [link("https://valegazette.example/helpful")] }]);
    const voters = await Promise.all(Array.from({ length: 20 }, (_, i) => db.user.create({ data: { email: `voter${i}-${post.id}@example.test` }, select: { id: true } })));
    await db.vote.createMany({ data: voters.map((voter) => ({ userId: voter.id, kind: "HELPFUL_EVIDENCE" as const, evidenceId: post.claims[0].evidence[0].id })) });
    const nudged = (await refreshPostScore(post.id)) as number;
    expect(nudged).toBeGreaterThan(post.visibilityScore);
    expect(nudged - post.visibilityScore).toBeLessThan(0.08);
  });
});

describe("what is refused, with a reason", () => {
  const refused = async (input: Record<string, unknown>, pattern: RegExp, author = ana) => {
    await expect(createPost(author, input)).rejects.toThrow(pattern);
    await expect(createPost(author, input)).rejects.toBeInstanceOf(PostError);
  };

  it("refuses posts that are missing what their kind needs", async () => {
    await refused({ type: "REPORT", body: BODY }, /headline/i);
    await refused({ type: "LOCAL_ISSUE", headline: "Potholes on Fen Lane", body: "Three months and counting." }, /town, city or neighbourhood/);
    await refused({ type: "FOOTAGE", body: "What I filmed." }, /photo, the video or the sound recording/);
    await refused({ type: "REPORT", headline: "Nothing to say", body: "   " }, /Write something/);
    // the Debate section is closed: a post of its own is a report, footage or a local issue (a reply is still a reply)
    await refused({ type: "DEBATE", body: "An argument, with nothing it answers." }, /a report, footage or a local issue/);
    await refused({ type: "DEBATE", headline: "An argument", body: "With a headline, and still not a kind of post.", topic: "Markets" }, /a report, footage or a local issue/);
    expect(await db.topic.count()).toBe(0);   // (and no post makes a topic any more)
  });

  it("refuses claims that are not part of the text or that overlap", async () => {
    const base = { type: "REPORT", headline: "H", body: BODY };
    await refused({ ...base, claims: [{ start: 0, end: BODY.length + 5 }] }, /not part of the text/);
    await refused({ ...base, claims: [{ start: 10, end: 10 }] }, /./);
    await refused({ ...base, claims: [{ start: 0, end: 30 }, { start: 20, end: 50 }] }, /overlap/);
  });

  it("refuses evidence that is nothing, or two things at once, or not a web address", async () => {
    const base = { type: "REPORT", headline: "H", body: BODY };
    await refused({ ...base, claims: [{ ...span(CLOSED), evidence: [{ type: "NEWS_ARTICLE" }] }] }, /exactly one/);
    await refused({ ...base, claims: [{ ...span(CLOSED), evidence: [{ type: "NEWS_ARTICLE", url: "https://a.example/1", linkedPostId: "x" }] }] }, /exactly one/);
    for (const bad of ["javascript:alert(1)", "ftp://files.example/x", "not a link", "//no-scheme.example"]) {
      await refused({ ...base, claims: [{ ...span(CLOSED), evidence: [{ type: "NEWS_ARTICLE", url: bad }] }] }, /web address/);
    }
  });

  it("refuses a file that is not the author's own, and a reply or challenge that points nowhere", async () => {
    const theirs = await db.mediaAsset.create({ data: { uploaderId: ben, kind: "IMAGE", status: "READY", storageKey: `media/test/${Date.now()}.jpg`, mimeType: "image/jpeg", bytes: 10, sha256: "0".repeat(64), metadataStripped: true } });
    await refused({ type: "FOOTAGE", body: "Mine, honest.", mediaIds: [theirs.id] }, /not available/);
    await refused({ type: "REPORT", headline: "H", body: BODY, claims: [{ ...span(CLOSED), evidence: [{ type: "FOOTAGE", mediaId: theirs.id }] }] }, /not available/);
    await refused({ type: "DEBATE", body: "A reply.", parentId: "no-such-post" }, /no longer there/);
    const one = await report([{ ...span(CLOSED) }]);
    const other = await report([{ ...span(CLOSED) }]);
    await refused({ type: "DEBATE", body: "Wrong thread.", parentId: one.id, challenge: { claimId: other.claims[0].id, explanation: "x", evidence: [link("https://a.example/1")] } }, /not part of this discussion/, ben);
    await refused({ type: "DEBATE", body: "No evidence.", parentId: one.id, challenge: { claimId: one.claims[0].id, explanation: "x", evidence: [] } }, /at least one/, ben);
  });

  it("writes nothing at all when a post is refused part-way", async () => {
    const before = await Promise.all([db.post.count(), db.claim.count(), db.evidence.count()]);
    await expect(createPost(ana, { type: "REPORT", headline: "H", body: BODY, claims: [{ ...span(CLOSED), evidence: [link("https://a.example/ok"), { type: "FOOTAGE", mediaId: "no-such-file" }] }] })).rejects.toThrow();
    expect(await Promise.all([db.post.count(), db.claim.count(), db.evidence.count()])).toEqual(before);
  });
});
