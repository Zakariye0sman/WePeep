// What other apps have, around following and accounts (the owner, 5 November 2026): a hashtag followed brings its posts
// into Following, never a longer tag's; the bell tells a follower each time someone posts, never of an anonymous post or
// a reply; one post's notifications can be turned off, the account's own notices never; "About this account" says who
// vouches for what; asking for a check mark goes to an administrator, who alone can give it. Against a real (temporary)
// database. The people and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { feed } = await import("@/lib/posts/queries");
const { toggleFollow } = await import("@/lib/posts/votes");
const { BELL_PER_DAY, ringBells, setBell } = await import("@/lib/notifications/followed");
const { mutePost, postMuted } = await import("@/lib/notifications/post-mutes");
const { notify } = await import("@/lib/notifications");
const { aboutLines, nameChange, pronounsFrom } = await import("@/lib/accounts/about");
const { CheckMarkError, askForCheckMark, checkMarkAsked, giveAskedCheckMark } = await import("@/lib/accounts/verified");

const DAY = 86_400_000;
let made = 0;
const person = async (name: string, extra: Record<string, unknown> = {}) =>
  (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: name, createdAt: new Date(Date.now() - 3 * DAY), ...extra }, select: { id: true } })).id;
const report = async (author: string, headline: string, body: string, extra: Record<string, unknown> = {}) => (await createPost(author, { type: "LOCAL_ISSUE", headline, body, place: "Kelso Street", ...extra })).id;

describe("a hashtag followed", () => {
  it("brings its posts into Following, and not a longer tag's", async () => {
    const reader = await person("reader");
    const writer = await person("writer");
    expect(await toggleFollow(reader, { tag: "flood" })).toBe(true);
    expect(await toggleFollow(reader, { tag: "not a tag" })).toBe(false);
    const tagged = await report(writer, "Water rising", "The river is over the path. #flood");
    await report(writer, "Still raining", "No sign of it stopping. #flooding");
    const { posts } = await feed({ tab: "following", viewerId: reader });
    expect(posts.map((post) => post.id)).toEqual([tagged]);
  });
});

describe("the bell", () => {
  it("is for someone followed, and tells each new post of theirs, never an anonymous one or a reply, and a few a day", async () => {
    const fan = await person("fan");
    const author = await person("author");
    expect(await setBell(fan, author, true)).toBe(false);   // (not followed yet)
    await toggleFollow(fan, { userId: author });
    expect(await setBell(fan, author, true)).toBe(true);
    const first = await report(author, "Market moved", "The market is on Sunday this week.");
    expect(await ringBells(first)).toBe(1);
    const hidden = await report(author, "Seen tonight", "Something odd by the bridge.", { anonymous: true });
    expect(await ringBells(hidden)).toBe(0);
    const reply = (await createPost(author, { type: "DEBATE", body: "And on Monday too.", parentId: first })).id;
    expect(await ringBells(reply)).toBe(0);
    for (let n = 1; n < BELL_PER_DAY + 2; n += 1) await ringBells(await report(author, `Update ${n}`, `Update number ${n} from the market.`));
    expect(await db.notification.count({ where: { userId: fan, kind: "FOLLOWED_POSTED" } })).toBe(BELL_PER_DAY);
  });
});

describe("one post's notifications, turned off", () => {
  it("quiets what happens on it and in its thread, but never a notice about the account", async () => {
    const owner = await person("owner");
    const other = await person("other");
    const post = await report(owner, "Road closed", "Kelso Street is closed for repairs.");
    const reply = (await createPost(other, { type: "DEBATE", body: "Until when?", parentId: post })).id;
    expect(await mutePost(owner, reply, true)).toBe(true);   // (from a reply: the whole thread)
    expect(await postMuted(owner, post)).toBe(true);
    expect(await notify({ userId: owner, kind: "REPLY", actorId: other, postId: reply })).toBe(false);
    expect(await notify({ userId: owner, kind: "LIKE", actorId: other, postId: post })).toBe(false);
    expect(await notify({ userId: owner, kind: "POST_REMOVED", postId: post })).toBe(true);   // (always told)
    await mutePost(owner, post, false);
    expect(await notify({ userId: owner, kind: "LIKE", actorId: other, postId: post })).toBe(true);
  });
});

describe("about an account", () => {
  it("says when it joined, who verified it, and how often its name changed; a first name is no change", async () => {
    const id = await person("gazette", { displayName: null });
    expect(await nameChange(id, "Kelso Gazette")).toEqual({});
    await db.user.update({ where: { id }, data: { displayName: "Kelso Gazette" } });
    expect(await nameChange(id, "Kelso Gazette")).toEqual({});
    expect(await nameChange(id, "The Kelso Gazette")).toMatchObject({ nameChanges: { increment: 1 } });
    const lines = aboutLines({ createdAt: new Date("2026-03-02T10:00:00Z"), verifiedAs: "News outlet", verifiedAt: new Date("2026-04-01T10:00:00Z"), officialAs: null, website: null, domainVerified: null, reporterType: "OUTLET", nameChanges: 2, nameChangedAt: new Date("2026-05-05T10:00:00Z") });
    expect(lines[0]).toBe("Joined March 2026.");
    expect(lines).toContain("Verified by WePeep as News outlet, since 1 April 2026.");
    expect(lines.at(-2)).toContain("changed 2 times, last on 5 May 2026");
    // (and its username, which can change since 13 November 2026: lib/accounts/handle.ts)
    expect(lines.at(-1)).toBe("Its username has never changed.");
    expect(pronounsFrom("  she /  her  ")).toBe("she / her");
    expect(pronounsFrom("   ")).toBeNull();
  });
});

describe("asking for a check mark", () => {
  it("is sent once, read and given by an administrator alone, and the account is told", async () => {
    const asker = await person("asker");
    const admin = await person("admin", { role: "ADMIN" });
    await expect(askForCheckMark(asker, { as: "x", how: "My staff page names me." })).rejects.toThrow(CheckMarkError);
    await askForCheckMark(asker, { as: "Reporter at the Kelso Gazette", how: "kelso-gazette.example/staff names me." });
    expect(await checkMarkAsked(asker)).toBeInstanceOf(Date);
    await expect(askForCheckMark(asker, { as: "Reporter at the Kelso Gazette", how: "Again, the staff page." })).rejects.toThrow("You have asked already");
    const asked = await db.feedback.findFirstOrThrow({ where: { userId: asker, kind: "VERIFICATION" }, select: { id: true } });
    await expect(giveAskedCheckMark({ id: asker, role: "USER" }, asked.id, "Reporter at the Kelso Gazette")).rejects.toThrow("Only an administrator");
    await giveAskedCheckMark({ id: admin, role: "ADMIN" }, asked.id, "Reporter, Kelso Gazette");
    expect((await db.user.findUniqueOrThrow({ where: { id: asker }, select: { verifiedAs: true } })).verifiedAs).toBe("Reporter, Kelso Gazette");
    expect(await checkMarkAsked(asker)).toBeNull();
    expect(await db.notification.count({ where: { userId: asker, kind: "ACCOUNT", detail: { contains: "verified" } } })).toBe(1);
  });
});
