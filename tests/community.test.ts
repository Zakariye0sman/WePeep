// What people do after a post is up -- attach evidence, like, mark evidence helpful, follow, flag -- and what the feeds
// then show. Against a real (temporary) database. Places, people and outlets are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { attachEvidence } = await import("@/lib/claims/attach");
const { toggleFollow, toggleHelpful, toggleLike } = await import("@/lib/posts/votes");
const { FlagError, raiseFlag, resolveFlag } = await import("@/lib/moderation");
const { feed, trackRecord } = await import("@/lib/posts/queries");
const { factCheckClaim } = await import("@/lib/factcheck/pipeline");
const { parseRange } = await import("@/lib/media/upload");
const { MAX_HELPFUL_BOOST, WIDE_FEED_THRESHOLD } = await import("@/lib/posts/ranking");

let ana: string, ben: string, cara: string, dev: string;
let moderator: { id: string; role: string };
beforeAll(async () => {
  const make = (name: string, role: "USER" | "MODERATOR" = "USER") => db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: `${name}@example.test`, username: name, role }, select: { id: true } });
  [ana, ben, cara, dev] = (await Promise.all([make("ana_reports"), make("ben_watches"), make("cara_checks"), make("dev_reads")])).map((user) => user.id);
  moderator = { id: (await make("desk", "MODERATOR")).id, role: "MODERATOR" };
});

const SENTENCE = "The Quarry Lane footbridge was closed on Monday.";
let counter = 0;
/** A report with one claim and the given links as its evidence. Each call uses its own outlets unless told otherwise. */
async function report(links: string[], author = ana, extra: Record<string, unknown> = {}) {
  counter += 1;
  const { id } = await createPost(author, {
    type: "REPORT",
    headline: `Footbridge closed (${counter})`,
    body: SENTENCE,
    place: "Quarry Lane",
    claims: [{ start: 0, end: SENTENCE.length, evidence: links.map((url) => ({ type: "NEWS_ARTICLE", url })) }],
    ...extra,
  });
  const claim = await db.claim.findFirstOrThrow({ where: { postId: id } });
  return { postId: id, claimId: claim.id };
}
const post = (id: string) => db.post.findUniqueOrThrow({ where: { id } });
const claim = (id: string) => db.claim.findUniqueOrThrow({ where: { id } });
const outlet = (name: string) => `https://${name}-${counter}.example/story`;

describe("attaching evidence to someone else's claim", () => {
  it("lets anyone add a second independent source, which corroborates the claim and lifts the post", async () => {
    const { postId, claimId } = await report(["https://first-paper.example/a"]);
    const before = (await post(postId)).visibilityScore;
    const jobs = await db.job.count();
    const result = await attachEvidence(ben, { claimId, side: "supporting", evidence: { type: "OFFICIAL_RECORD", url: "https://parish-council.example/notice/7" } });
    expect(result.status).toBe("CORROBORATED");
    expect((await claim(claimId)).independentSourceCount).toBe(2);
    expect((await post(postId)).visibilityScore).toBeGreaterThan(before);
    expect(await db.job.count()).toBe(jobs + 1);   // a fresh analysis, for the evidence as it now stands
  });

  it("makes a claim disputed when evidence is attached against it, and asks why it contradicts", async () => {
    const { claimId } = await report([outlet("gazette")]);
    await expect(attachEvidence(ben, { claimId, side: "countering", evidence: { type: "FOOTAGE", url: "https://other-paper.example/open" } })).rejects.toThrow(/why that contradicts/);
    const result = await attachEvidence(ben, { claimId, side: "countering", evidence: { type: "NEWS_ARTICLE", url: "https://other-paper.example/open", note: "It reports people crossing on Monday evening." } });
    expect(result.status).toBe("DISPUTED");
  });

  it("refuses the same link twice, and a claim that is not there", async () => {
    const url = "https://the-herald.example/footbridge";
    const { claimId } = await report([url]);
    await expect(attachEvidence(ben, { claimId, side: "supporting", evidence: { type: "NEWS_ARTICLE", url } })).rejects.toThrow(/already attached/);
    await expect(attachEvidence(ben, { claimId: "no-such-claim", side: "supporting", evidence: { type: "NEWS_ARTICLE", url: "https://x.example/1" } })).rejects.toThrow(/no longer there/);
    await expect(attachEvidence(ben, { claimId, side: "sideways", evidence: { type: "NEWS_ARTICLE", url: "https://x.example/1" } })).rejects.toBeInstanceOf(PostError);
  });
});

describe("likes", () => {
  it("are counted, and change nothing about where a post appears", async () => {
    const evidenced = await report(["https://paper-one.example/x", "https://paper-two.example/x"]);
    const bare = await createPost(ana, { type: "REPORT", headline: "Everyone loves this one", body: "No claims here, just a popular post." });
    const scoreBefore = (await post(bare.id)).visibilityScore;
    for (const fan of [ben, cara, dev, moderator.id]) expect(await toggleLike(fan, bare.id)).toBe(true);
    expect(await db.vote.count({ where: { postId: bare.id, kind: "LIKE" } })).toBe(4);
    expect((await post(bare.id)).visibilityScore).toBe(scoreBefore);

    const best = await feed({ tab: "corroborated" });
    expect(best.posts.map((card) => card.id)).toContain(evidenced.postId);
    expect(best.posts.map((card) => card.id)).not.toContain(bare.id);
    expect(best.posts.every((card) => card.visibilityScore >= WIDE_FEED_THRESHOLD)).toBe(true);
    // ordered by score, never by likes
    const scores = best.posts.map((card) => card.visibilityScore);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));

    expect(await toggleLike(ben, bare.id)).toBe(false);   // (a second press takes the like back)
    expect(await db.vote.count({ where: { postId: bare.id, kind: "LIKE" } })).toBe(3);
  });
});

describe("“this evidence helped”", () => {
  it("nudges the post's score within a small range, and cannot be given to your own evidence", async () => {
    const { postId, claimId } = await report([outlet("courier")]);
    const evidence = await db.evidence.findFirstOrThrow({ where: { claimId } });
    const before = (await post(postId)).visibilityScore;
    expect(await toggleHelpful(ana, { evidenceId: evidence.id })).toBe(false);   // her own
    for (const reader of [ben, cara, dev]) expect(await toggleHelpful(reader, { evidenceId: evidence.id })).toBe(true);
    const after = (await post(postId)).visibilityScore;
    expect(after).toBeGreaterThan(before);
    expect(after).toBeLessThanOrEqual(before * MAX_HELPFUL_BOOST);
    expect((await claim(claimId)).status).toBe("SUPPORTED");   // a badge is never changed by votes
  });
});

describe("the feeds", () => {
  it("show a followed person's posts whatever their score, and ask for a place before showing Local", async () => {
    const quiet = await createPost(cara, { type: "REPORT", headline: "A quiet note", body: "Nothing to prove here." });
    expect((await feed({ tab: "following" })).empty).toBe("sign-in");
    expect((await feed({ tab: "following", viewerId: dev })).empty).toBe("nothing-followed");
    expect(await toggleFollow(dev, { userId: cara })).toBe(true);
    expect(await toggleFollow(dev, { userId: dev })).toBe(false);   // not yourself
    expect((await feed({ tab: "following", viewerId: dev })).posts.map((card) => card.id)).toContain(quiet.id);

    expect((await feed({ tab: "local", viewerId: dev })).empty).toBe("no-place");
    const place = await db.location.findUniqueOrThrow({ where: { slug: "quarry-lane" } });
    const local = await feed({ tab: "local", viewerId: dev, placeId: place.id });
    expect(local.posts.length).toBeGreaterThan(0);
    expect(local.posts.every((card) => card.location?.slug === "quarry-lane")).toBe(true);
  });

  it("put a newer report above an older one in Breaking, and a better evidenced one above a bare one of the same age", async () => {
    const bare = await report([]);
    const evidenced = await report(["https://paper-a.example/1", "https://record-office.example/1"]);
    const old = await report(["https://paper-b.example/1", "https://record-office-b.example/1"]);
    const now = new Date();
    await db.post.updateMany({ where: { id: { in: [bare.postId, evidenced.postId] } }, data: { createdAt: new Date(now.getTime() - 60 * 60 * 1000) } });
    await db.post.update({ where: { id: old.postId }, data: { createdAt: new Date(now.getTime() - 48 * 60 * 60 * 1000) } });
    const order = (await feed({ tab: "breaking", now })).posts.map((card) => card.id);
    expect(order.indexOf(evidenced.postId)).toBeLessThan(order.indexOf(bare.postId));
    expect(order.indexOf(bare.postId)).toBeLessThan(order.indexOf(old.postId));
  });
});

describe("flags and removal", () => {
  it("removes a post only through an upheld flag naming one of the four rules, and says why", async () => {
    const { postId } = await report(["https://paper-c.example/1", "https://paper-d.example/1"]);
    await expect(raiseFlag(ben, { kind: "I_DISAGREE", postId, reason: "This is simply wrong and should go." })).rejects.toBeInstanceOf(FlagError);
    await expect(raiseFlag(ben, { kind: "SPAM", postId, reason: "short" })).rejects.toThrow(/sentence or two/);
    const flag = await raiseFlag(ben, { kind: "DOXXING", postId, reason: "It gives a private person's home address." });
    await expect(raiseFlag(ben, { kind: "DOXXING", postId, reason: "It gives a private person's home address." })).rejects.toThrow(/already flagged/);

    await expect(resolveFlag({ id: cara, role: "USER" }, { flagId: flag.id, upheld: true, resolution: "I am not a moderator at all." })).rejects.toThrow(/Only a moderator/);
    await resolveFlag(moderator, { flagId: flag.id, upheld: true, resolution: "The post published a private home address." });
    const removed = await post(postId);
    expect([removed.removalReason, removed.removalNote, removed.removedById]).toEqual(["DOXXING", "The post published a private home address.", moderator.id]);
    expect((await feed({ tab: "corroborated" })).posts.map((card) => card.id)).not.toContain(postId);
    await expect(resolveFlag(moderator, { flagId: flag.id, upheld: false, resolution: "Changing my mind after the fact." })).rejects.toThrow(/already been resolved/);
  });

  it("leaves a post up when a flag is not upheld", async () => {
    const { postId } = await report([outlet("standard")]);
    const flag = await raiseFlag(cara, { kind: "SPAM", postId, reason: "I do not like what this post says." });
    await resolveFlag(moderator, { flagId: flag.id, upheld: false, resolution: "Disagreeing with a post is not one of the four reasons." });
    expect((await post(postId)).removedAt).toBeNull();
    expect((await db.flag.findUniqueOrThrow({ where: { id: flag.id } })).status).toBe("REJECTED");
  });

  it("withdraws an analysis when a flag on it is upheld: the badge goes back to the evidence's own", async () => {
    const { claimId } = await report(["https://paper-e.example/1", "https://paper-f.example/1"]);
    const lowering = JSON.stringify({
      rating: "UNSUPPORTED",
      confidence: "LOW",
      reasoning: "Neither page mentions Monday.",
      evidence: [],
      origin: { earliestEvidenceId: null, account: "Not shown." },
      framing: { loadedness: 0, leansToward: "", reasoning: "Plain wording.", phrases: [], oneSidedSourcing: false },
      whatWouldChange: ["A page that gives the day."],
    });
    const run = await factCheckClaim(claimId, { provider: { name: "test", model: "test", complete: async () => lowering }, readPage: async () => ({ title: null, text: "The footbridge is closed." }) });
    expect(run.outcome).toBe("stored");
    expect((await claim(claimId)).status).toBe("UNSUPPORTED");

    const checkId = run.outcome === "stored" ? run.factCheckId : "";
    const flag = await raiseFlag(ana, { kind: "BREAKDOWN_WRONG", factCheckId: checkId, reason: "Both pages do give the day, in their headlines." });
    await resolveFlag(moderator, { flagId: flag.id, upheld: true, resolution: "The headlines give the day. The analysis is withdrawn." });
    expect((await db.factCheck.findUniqueOrThrow({ where: { id: checkId } })).supersededAt).not.toBeNull();
    expect((await claim(claimId)).status).toBe("CORROBORATED");
    expect(await db.job.count({ where: { dedupeKey: `${claimId}:after-flag:${flag.id}` } })).toBe(1);
  });
});

describe("a person's record", () => {
  it("counts their claims by badge, and what they attached to other people's", async () => {
    const eve = (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: "eve@example.test", username: "eve_files" }, select: { id: true } })).id;
    await report(["https://paper-g.example/1", "https://paper-h.example/1"], eve);
    await report([], eve);
    const other = await report([outlet("tribune")]);
    await attachEvidence(eve, { claimId: other.claimId, side: "countering", evidence: { type: "DATA", url: "https://figures.example/1", note: "The count shows it was open." } });
    const record = await trackRecord(eve);
    expect(record).toMatchObject({ posts: 2, claims: 2, challengesMade: 1 });
    expect([record.byStatus.CORROBORATED, record.byStatus.UNSUPPORTED]).toEqual([1, 1]);
  });
});

describe("the part of a file a browser asks for", () => {
  it("is read from the Range header", () => {
    expect(parseRange(null, 1000)).toBeNull();
    expect(parseRange("bytes=0-99", 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=900-", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=-100", 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=0-5000", 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRange("bytes=1000-", 1000)).toBe("unsatisfiable");
    expect(parseRange("pages=1-2", 1000)).toBeNull();
  });
});
