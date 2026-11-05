// Social (the news app spec, batch 7; docs/features/social.md): notes above the Inbox, the local reporter directory,
// communities and finding friends (stories, close friends, highlights and broadcast channels were closed on 5 November
// 2026). Against a real (temporary) database. People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { decide } = await import("@/lib/posts/verification");
const { feed } = await import("@/lib/posts/queries");
const { notesFor, setNote, NOTE_HOURS } = await import("@/lib/social/notes");
const { reportersNear } = await import("@/lib/social/directory");
const { CommunityError, communityPage, joinCommunity, manageMember, startCommunity, takeOutOfCommunity } = await import("@/lib/social/communities");
const { emailFingerprint, findByFingerprints, setFindable } = await import("@/lib/social/find");
const { resetLimits } = await import("@/lib/moderation/limits");

let made = 0;
async function person(name: string, data: Record<string, unknown> = {}): Promise<{ id: string; username: string; email: string }> {
  made += 1;
  const username = `${name}_${made}`;
  const email = `${username}@example.test`;
  const { id } = await db.user.create({ data: { email, username, createdAt: new Date(Date.now() - 7 * 86_400_000), ...data } as never, select: { id: true } });
  return { id, username, email };
}
const follow = (followerId: string, userId: string) => db.follow.create({ data: { followerId, userId } });
let words = 0;
async function report(authorId: string, place = "Lindale", extra: Record<string, unknown> = {}): Promise<string> {
  words += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `Market moved at ${place}, report ${words}`, body: `The Saturday market moved to the square, ${words}.`, place, ...extra } as never)).id;
}

describe("notes above the Inbox", () => {
  it("are seen by people who follow each other, for a day", async () => {
    resetLimits();
    const ana = await person("ana");
    const mutual = await person("mutual");
    const oneWay = await person("oneway");
    await follow(mutual.id, ana.id);
    await follow(ana.id, mutual.id);
    await follow(oneWay.id, ana.id);
    await setNote(ana.id, "  At the   town hall ");
    expect((await notesFor(mutual.id)).others.map((one) => one.note)).toEqual(["At the town hall"]);
    expect((await notesFor(oneWay.id)).others).toEqual([]);
    expect((await notesFor(ana.id)).mine?.note).toBe("At the town hall");
    const later = new Date(Date.now() + (NOTE_HOURS + 1) * 3_600_000);
    expect((await notesFor(mutual.id, later)).others).toEqual([]);
    await setNote(ana.id, "");
    expect((await notesFor(ana.id)).mine).toBeNull();
  });
});

describe("the local reporter directory", () => {
  it("puts verified reports first, never counts anonymous ones, and leaves out people who chose not to be found", async () => {
    resetLimits();
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const trusted = await person("trusted");
    const busy = await person("busy");
    const hidden = await person("hidden");
    const shy = await person("shy", { searchable: false });
    const good = await report(trusted.id, "Oakhurst");
    await decide(checker.id, good, "VERIFIED", "The council's notice says the same.");
    for (let at = 0; at < 3; at += 1) await report(busy.id, "Oakhurst");
    await report(hidden.id, "Oakhurst", { anonymous: true });
    await report(shy.id, "Oakhurst");
    const place = await db.location.findFirstOrThrow({ where: { name: "Oakhurst" } });
    const listed = await reportersNear(place.id, null);
    expect(listed.map((one) => one.username)).toEqual([trusted.username, busy.username]);
    expect(listed[0]).toMatchObject({ reportsHere: 1, verified: 1, accuracy: 100 });
    expect(listed[1]).toMatchObject({ reportsHere: 3, verified: 0, accuracy: null });
    await db.block.create({ data: { blockerId: trusted.id, blockedId: checker.id } });
    expect((await reportersNear(place.id, checker.id)).map((one) => one.username)).toEqual([busy.username]);
  });
});

describe("communities", () => {
  it("are posted in by their members, are in their Following feeds, and are looked after by their admins", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const cat = await person("cat");
    const slug = await startCommunity(ana.id, { name: "Lindale Neighbours!", about: "What is happening on our streets" });
    expect(slug).toBe("lindale-neighbours");
    expect(await startCommunity(ben.id, { name: "Lindale neighbours" })).toBe("lindale-neighbours-2");
    const { community } = (await communityPage(slug, null))!;
    await expect(report(ben.id, "Lindale", { communityId: community.id })).rejects.toThrow(/Join the community/);
    await joinCommunity(ben.id, community.id, true);
    await joinCommunity(cat.id, community.id, true);
    const id = await report(ben.id, "Lindale", { communityId: community.id });
    const shown = (await communityPage(slug, cat.id))!;
    expect([shown.member, shown.admin, shown.community.members]).toEqual([true, false, 3]);
    expect(shown.posts.map((post) => post.id)).toEqual([id]);
    expect(shown.posts[0].community?.name).toBe("Lindale Neighbours!");
    expect((await feed({ tab: "following", viewerId: cat.id })).posts.map((post) => post.id)).toContain(id);

    await expect(takeOutOfCommunity(cat.id, id)).rejects.toBeInstanceOf(CommunityError);
    await expect(manageMember(cat.id, community.id, ben.id, "out")).rejects.toBeInstanceOf(CommunityError);
    await expect(joinCommunity(ana.id, community.id, false)).rejects.toThrow(/another member an admin/);
    await manageMember(ana.id, community.id, cat.id, "admin");
    await joinCommunity(ana.id, community.id, false);
    await takeOutOfCommunity(cat.id, id);
    const post = await db.post.findUniqueOrThrow({ where: { id } });
    expect([post.communityId, post.removedAt]).toEqual([null, null]);
    await manageMember(cat.id, community.id, ben.id, "out");
    expect((await communityPage(slug, ben.id))!.member).toBe(false);
  });
  it("do not say where a report was made while its place is held back", async () => {
    resetLimits();
    const ana = await person("ana");
    const reader = await person("reader");
    const slug = await startCommunity(ana.id, { name: "Quiet corner" });
    const { community } = (await communityPage(slug, null))!;
    const id = await report(ana.id, "Lindale", { communityId: community.id, placeDelay: 60 });
    expect((await communityPage(slug, reader.id))!.posts).toEqual([]);
    const card = (await feed({ tab: "breaking", viewerId: reader.id })).posts.find((post) => post.id === id)!;
    expect(card.community).toBeNull();
  });
});

describe("finding friends", () => {
  it("finds only people who chose it, by a fingerprint, never oneself or across a block", async () => {
    resetLimits();
    const ana = await person("ana");
    const open = await person("open");
    const closed = await person("closed");
    const blocked = await person("blocked");
    await setFindable(open.id, true);
    await setFindable(blocked.id, true);
    await setFindable(ana.id, true);
    await db.block.create({ data: { blockerId: blocked.id, blockedId: ana.id } });
    await follow(ana.id, open.id);
    const found = await findByFingerprints(ana.id, [open.email, closed.email, blocked.email, ana.email, "not a fingerprint"].map((email) => (email.includes("@") ? emailFingerprint(email.toUpperCase()) : email)));
    expect(found.map((one) => [one.username, one.following])).toEqual([[open.username, true]]);
    expect(JSON.stringify(found)).not.toContain("@example.test");
    await setFindable(open.id, false);
    expect((await db.user.findUniqueOrThrow({ where: { id: open.id } })).emailHash).toBeNull();
    expect(await findByFingerprints(ana.id, [emailFingerprint(open.email)])).toEqual([]);
  });
});
