// Editing and deleting your own post, being told what concerns you, and searching. Against a real (temporary)
// database. The people, places and outlets are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { deletePost, editPost, revisionsOf } = await import("@/lib/posts/manage");
const { attachEvidence } = await import("@/lib/claims/attach");
const { toggleFollow } = await import("@/lib/posts/votes");
const { raiseFlag, resolveFlag } = await import("@/lib/moderation");
const { factCheckClaim } = await import("@/lib/factcheck/pipeline");
const { markAllRead, notificationsFor, unreadNotificationCount } = await import("@/lib/notifications");
const { peopleStartingWith, search } = await import("@/lib/search");
const { newPostsSince } = await import("@/lib/posts/queries");

let made = 0;
const person = async (name: string, role: "USER" | "MODERATOR" = "USER") =>
  (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: `${name[0].toUpperCase()}${name.slice(1)} Example`, role }, select: { id: true } })).id;
let ana: string, ben: string, cara: string, mod: string;
beforeAll(async () => {
  [ana, ben, cara, mod] = await Promise.all([person("ana"), person("ben"), person("cara"), person("desk", "MODERATOR")]);
});

const FIRST = "The Kelso Street market was closed on Saturday.";
const SECOND = "Traders were told on Friday night.";
async function report(author: string, body = `${FIRST} ${SECOND}`, marked = [FIRST, SECOND]) {
  const { id } = await createPost(author, {
    type: "REPORT",
    headline: "Market closed",
    body,
    place: "Kelso Street",
    claims: marked.map((sentence) => ({ start: body.indexOf(sentence), end: body.indexOf(sentence) + sentence.length, evidence: [{ type: "NEWS_ARTICLE", url: `https://kelso-news.example/${encodeURIComponent(sentence)}` }] })),
  });
  return id;
}
const claimsOf = (postId: string) => db.claim.findMany({ where: { postId }, orderBy: { position: "asc" } });

describe("editing your own post", () => {
  it("keeps every earlier wording, and keeps a claim marked while its sentence is still there", async () => {
    const postId = await report(ana);
    const body = `Update: ${FIRST} It reopened on Monday. ${SECOND}`;
    const result = await editPost(ana, postId, { headline: "Market closed, then reopened", body });
    expect(result.droppedClaims).toBe(0);
    const post = await db.post.findUniqueOrThrow({ where: { id: postId } });
    expect([post.headline, post.body, post.editedAt !== null]).toEqual(["Market closed, then reopened", body, true]);
    const claims = await claimsOf(postId);
    expect(claims.map((claim) => body.slice(claim.startOffset, claim.endOffset))).toEqual([FIRST, SECOND]);   // drawn on the same words, where they now are
    const [revision] = await revisionsOf(postId);
    expect([revision.headline, revision.body]).toEqual(["Market closed", `${FIRST} ${SECOND}`]);
  });

  it("drops a claim only its author backed when its sentence is edited away", async () => {
    const postId = await report(ana);
    const result = await editPost(ana, postId, { headline: "Market closed", body: `${FIRST} Traders heard late.` });
    expect(result.droppedClaims).toBe(1);
    expect((await claimsOf(postId)).map((claim) => claim.text)).toEqual([FIRST]);
  });

  it("will not edit away a claim other people have answered, and lets nobody else edit", async () => {
    const postId = await report(ana);
    const [, second] = await claimsOf(postId);
    await attachEvidence(ben, { claimId: second.id, side: "countering", evidence: { type: "NEWS_ARTICLE", url: "https://other-paper.example/told", note: "They were told on Thursday." } });
    await expect(editPost(ana, postId, { headline: "Market closed", body: FIRST })).rejects.toThrow(/has to stay exactly as it is/);
    await expect(editPost(ben, postId, { headline: "Hijacked", body: FIRST })).rejects.toThrow(/Only the person who wrote/);
    await expect(editPost(ana, postId, { headline: "", body: `${FIRST} ${SECOND}` })).rejects.toThrow(/headline/);
    expect((await db.post.findUniqueOrThrow({ where: { id: postId } })).editedAt).toBeNull();
  });
});

describe("deleting your own post", () => {
  it("removes a post with no replies entirely, and evidence elsewhere that cited it", async () => {
    const postId = await report(ana);
    const other = await report(cara);
    const [claim] = await claimsOf(other);
    await attachEvidence(cara, { claimId: claim.id, side: "supporting", evidence: { type: "NEWS_ARTICLE", linkedPostId: postId } });
    expect((await db.claim.findUniqueOrThrow({ where: { id: claim.id } })).independentSourceCount).toBe(2);
    await expect(deletePost(ben, postId)).rejects.toThrow(/Only the person who wrote/);
    await deletePost(ana, postId);
    expect(await db.post.findUnique({ where: { id: postId } })).toBeNull();
    expect(await db.evidence.count({ where: { linkedPostId: postId } })).toBe(0);
    expect((await db.claim.findUniqueOrThrow({ where: { id: claim.id } })).independentSourceCount).toBe(1);
  });

  it("leaves the place of a post with replies, empty, so the replies still make sense", async () => {
    const postId = await report(ana);
    const reply = await createPost(ben, { type: "DEBATE", body: "Was it closed all day?", parentId: postId });
    await deletePost(ana, postId);
    const left = await db.post.findUniqueOrThrow({ where: { id: postId } });
    expect([left.body, left.headline, left.removalReason, left.removedById === ana, left.removedAt !== null]).toEqual(["", null, null, true, true]);
    expect(await db.claim.count({ where: { postId } })).toBe(0);
    expect(await db.post.findUnique({ where: { id: reply.id } })).not.toBeNull();
    await expect(deletePost(ana, postId)).rejects.toThrow(/no longer there/);
  });
});

describe("notifications", () => {
  it("tell people about replies, challenges, evidence, followers and decisions -- never about what they did themselves", async () => {
    const writer = await person("writer"), replier = await person("replier");
    const postId = await report(writer);
    const [claim] = await claimsOf(postId);

    await createPost(replier, { type: "DEBATE", body: "Thanks for this.", parentId: postId });
    await createPost(replier, {
      type: "DEBATE",
      body: "The market was open in the afternoon.",
      parentId: postId,
      challenge: { claimId: claim.id, explanation: "Photos show stalls open at 3pm.", evidence: [{ type: "NEWS_ARTICLE", url: "https://kelso-news.example/afternoon" }] },
    });
    await attachEvidence(replier, { claimId: claim.id, side: "supporting", evidence: { type: "OFFICIAL_RECORD", url: "https://council.kelso.example/notice" } });
    await attachEvidence(writer, { claimId: claim.id, side: "supporting", evidence: { type: "DATA", url: "https://figures.kelso.example/1" } });   // their own: nothing
    await toggleFollow(replier, { userId: writer });
    await createPost(writer, { type: "DEBATE", body: "Replying in my own thread.", parentId: postId });                                              // their own: nothing

    const notes = await notificationsFor(writer);
    expect(notes.map((note) => note.kind).sort()).toEqual(["CHALLENGE", "EVIDENCE_FOR", "FIRST_REPORT", "FOLLOW", "REPLY"]);   // the challenge, not also a reply for it
    expect(notes.find((note) => note.kind === "CHALLENGE")!).toMatchObject({ text: expect.stringContaining("challenged your claim"), detail: FIRST, href: `/post/${postId}#claim-${claim.id}` });
    expect(notes.find((note) => note.kind === "FOLLOW")!.href).toMatch(/^\/u\/replier_/);
    expect(await unreadNotificationCount(writer)).toBe(5);
    await markAllRead(writer);
    expect(await unreadNotificationCount(writer)).toBe(0);
    expect(await unreadNotificationCount(replier)).toBe(0);
  });

  it("tell the author when an analysis of their claim is ready, and the people concerned by a moderator's decision", async () => {
    const writer = await person("analysed"), flagger = await person("flagger");
    const postId = await report(writer);
    const [claim] = await claimsOf(postId);
    const answer = JSON.stringify({
      rating: "SUPPORTED", confidence: "MEDIUM", reasoning: "E1 reports it.", evidence: [],
      origin: { earliestEvidenceId: null, account: "Not shown." },
      framing: { loadedness: 0, leansToward: "", reasoning: "Plain.", phrases: [], oneSidedSourcing: false },
      whatWouldChange: ["A second source."],
    });
    await factCheckClaim(claim.id, { provider: { name: "test", model: "test", complete: async () => answer }, readPage: async () => ({ title: null, text: "It was closed." }) });
    expect((await notificationsFor(writer)).map((note) => note.kind)).toEqual(["ANALYSIS", "FIRST_REPORT"]);

    const flag = await raiseFlag(flagger, { kind: "SPAM", postId, reason: "This is an advert, not a report." });
    await resolveFlag({ id: mod, role: "MODERATOR" }, { flagId: flag.id, upheld: true, resolution: "It advertised a market stall." });
    expect((await notificationsFor(writer))[0]).toMatchObject({ kind: "POST_REMOVED", detail: "It advertised a market stall." });
    expect((await notificationsFor(flagger))[0]).toMatchObject({ kind: "FLAG_DECIDED", detail: "Upheld: It advertised a market stall." });
  });
});

describe("search", () => {
  it("finds people, posts and places, and never a removed post", async () => {
    const searcher = await person("searcher");
    const { id } = await createPost(searcher, { type: "REPORT", headline: "Should the Kelso market move indoors?", body: "The covered hall would keep traders dry." });
    const gone = await createPost(searcher, { type: "REPORT", headline: "Stalls moved", body: "A Kelso market post that will be deleted." });
    await deletePost(searcher, gone.id);

    const found = await search("kelso market");
    expect(found.posts.map((post) => post.id)).toContain(id);
    expect(found.posts.map((post) => post.id)).not.toContain(gone.id);
    expect(found.places.map((place) => place.slug)).toEqual([]);   // ("kelso market" is not a place's name)
    expect((await search("Kelso Street")).places.map((place) => place.slug)).toEqual(["kelso-street"]);
    expect((await search("@searcher")).people.map((person) => person.id)).toContain(searcher);
    expect((await search("Searcher Example")).people.map((person) => person.id)).toContain(searcher);
    expect(await search("   ")).toEqual({ query: "", people: [], posts: [], places: [], events: [] });
    expect((await search("example.test")).people).toEqual([]);   // email addresses are never searched
  });
});

describe("one person's posts", () => {
  it("are looked among alone, never the ones they posted as an anonymous source, and no people or places with them", async () => {
    const source = await person("source"), other = await person("othersource");
    const name = (await db.user.findUniqueOrThrow({ where: { id: source }, select: { username: true } })).username!;
    const mine = await createPost(source, { type: "REPORT", headline: "Ferry timetable changed", body: "The ferry runs later now." });
    const masked = await createPost(source, { type: "REPORT", headline: "Ferry crew walked out", body: "The ferry crew walked out.", anonymous: true });
    const theirs = await createPost(other, { type: "REPORT", headline: "Ferry fares up", body: "The ferry costs more." });
    const found = await search("ferry", { from: `@${name.toUpperCase()}` });
    expect(found.posts.map((post) => post.id)).toEqual([mine.id]);
    expect([found.people, found.places, found.events]).toEqual([[], [], []]);
    expect((await search("ferry")).posts.map((post) => post.id)).toEqual(expect.arrayContaining([mine.id, masked.id, theirs.id]));
  });
});

describe("suggestions while writing a mention", () => {
  it("are the people whose username begins so, the ones followed first; never someone hidden from search, blocked either way, or the writer", async () => {
    const writer = await person("mwriter");
    const [mira, milo, mina, mia] = await Promise.all([person("mira"), person("milo"), person("mina"), person("mia")]);
    await db.user.update({ where: { id: mina }, data: { searchable: false } });
    await db.block.create({ data: { blockerId: mia, blockedId: writer } });
    await toggleFollow(writer, { userId: milo });
    const names = async (typed: string) => (await peopleStartingWith(typed, writer)).map((found) => found.username);
    const usernameOf = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id }, select: { username: true } })).username;
    expect(await names("@mi")).toEqual([await usernameOf(milo), await usernameOf(mira)]);
    expect(await names("MIR")).toEqual([await usernameOf(mira)]);   // (as usernames are kept: small letters)
    expect(await names("mw")).toEqual([]);   // (never the writer)
    expect(await names("@")).toEqual([]);
    expect(await names("m'; drop")).toEqual([]);   // (only what a username can be made of is looked for)
  });
});

describe("the button saying how many new posts there are", () => {
  it("counts what came into Breaking, or the people and places followed, since the page was drawn; never the reader's own", async () => {
    const reader = await person("reader");
    const followed = await person("followed");
    const stranger = await person("stranger");
    await toggleFollow(reader, { userId: followed });
    // (the page drawn now: what earlier tests posted came before it)
    const drawn = new Date();
    await new Promise((done) => setTimeout(done, 10));
    expect(await newPostsSince({ tab: "breaking", since: drawn })).toBe(0);
    await createPost(followed, { type: "REPORT", headline: "Bridge closed", body: "The Kelso bridge is closed for repairs." });
    await createPost(stranger, { type: "REPORT", headline: "Bus late", body: "The 41 bus was an hour late." });
    await createPost(reader, { type: "REPORT", headline: "My own", body: "Something the reader posted." });
    expect(await newPostsSince({ tab: "breaking", viewerId: reader, since: drawn })).toBe(2);
    expect(await newPostsSince({ tab: "following", viewerId: reader, since: drawn })).toBe(1);
    expect(await newPostsSince({ tab: "following", since: drawn })).toBe(0);   // (nobody signed in follows nothing)
    expect(await newPostsSince({ tab: "nearby", viewerId: reader, since: drawn })).toBe(0);   // (not a feed new posts come into at the top)
    expect(await newPostsSince({ tab: "breaking", viewerId: reader, since: new Date() })).toBe(0);
  });
});
