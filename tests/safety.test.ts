// Safety and source protection (the news app spec, batch 5; docs/features/safety.md): posting anonymously and what
// everyone else sees of it, the place's delay, hiding a post, comments held for approval, restrict and Limits, the
// panic button and emergency contacts, complaints and the right of reply, the evidence file, sign-ins, quiet hours and
// wellbeing. Against a real (temporary) database. People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { feed, placePosts, profilePosts } = await import("@/lib/posts/queries");
const { hideWhoAndWhere, placeHeld, ANONYMOUS_NAME } = await import("@/lib/posts/anonymous");
const { hidePost, showPost, hiddenPosts } = await import("@/lib/posts/hidden");
const { commentsOn } = await import("@/lib/posts/comments");
const { reporterRecord } = await import("@/lib/accounts/record");
const { mapNews } = await import("@/lib/places/map-news");
const { approveComment, declineComment, holdFor, mayStartConversation, removeComment, setLimits, toggleRestrict } = await import("@/lib/safety/comments");
const { addContact, panic, panicDoes, SafetyError } = await import("@/lib/safety/panic");
const { copyrightStrikes, decideComplaint, fileComplaint, fileCounterNotice, repliesOn, ComplaintError } = await import("@/lib/safety/complaints");
const { CHILD_SAFETY_NOTE, keptForChildSafety, recordReportNumber, reportsToMake } = await import("@/lib/safety/child-safety");
const { restorePost, takeDown } = await import("@/lib/moderation");
const { evidenceFile } = await import("@/lib/safety/evidence");
const { endSignIn, sessionMark, signInsOf } = await import("@/lib/safety/sessions");
const { inQuietHours } = await import("@/lib/notifications/quiet");
const { dueNote, HEAVY_MINUTES } = await import("@/components/safety/wellbeing");
const { resetLimits } = await import("@/lib/moderation/limits");

let made = 0;
async function person(name: string, data: Record<string, unknown> = {}): Promise<string> {
  made += 1;
  const username = `${name}_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 7 * 86_400_000), ...data } as never, select: { id: true } })).id;
}
let words = 0;
async function report(authorId: string, extra: Record<string, unknown> = {}): Promise<string> {
  words += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `Bridge closed at Wexmoor, report ${words}`, body: `The old bridge at Wexmoor was closed at ${words} past nine for repairs.`, place: "Wexmoor", ...extra } as never)).id;
}
const reply = async (authorId: string, parentId: string, body = "Is the footbridge open?") => createPost(authorId, { type: "DEBATE", body, parentId });

describe("what everyone else sees of an anonymous post (hideWhoAndWhere)", () => {
  const post = {
    id: "p1",
    anonymous: true,
    author: { id: "u1", username: "ana", displayName: "Ana", avatarId: "a1", verifiedAs: "Ana Reyes" },
    quoteOf: { id: "p0", anonymous: false, author: { id: "u1", username: "ana", displayName: "Ana" } },
    claims: [{ evidence: [{ submittedById: "u1", submittedBy: { id: "u1", username: "ana" } }, { submittedById: "u2", submittedBy: { id: "u2", username: "ben" } }] }],
    createdAt: new Date("2026-10-30T09:00:00Z"),
  };
  it("is nobody in particular, with anything of the author's inside it", () => {
    const seen = hideWhoAndWhere(post, "u9");
    expect(seen.author).toEqual({ id: "", username: null, displayName: ANONYMOUS_NAME, avatarId: null, verifiedAs: null });
    expect(seen.quoteOf.author.username).toBeNull();
    expect(seen.claims[0].evidence[0]).toEqual({ submittedById: "", submittedBy: { id: "", username: null } });
    expect(seen.claims[0].evidence[1].submittedBy.username).toBe("ben");
    expect(JSON.stringify(seen)).not.toContain("u1");
    expect(seen.createdAt).toBeInstanceOf(Date);
    // (a copy: what was read is left as it was)
    expect(post.author.username).toBe("ana");
  });
  it("is the author, to the author", () => {
    expect(hideWhoAndWhere(post, "u1").author.username).toBe("ana");
  });
  it("has no place while the place is held back, and has it after", () => {
    const now = new Date("2026-10-30T09:10:00Z");
    const held = { id: "p2", authorId: "u1", placeShownAt: new Date("2026-10-30T09:30:00Z"), locationId: "l1", location: { name: "Wexmoor" }, incidentId: "i1", preciseLocationOptIn: true, preciseLatitude: 51.5, preciseLongitude: -0.1 };
    expect(placeHeld(held, now)).toBe(true);
    expect(hideWhoAndWhere(held, "u9", now)).toMatchObject({ locationId: null, location: null, incidentId: null, preciseLocationOptIn: false, preciseLatitude: null });
    expect(hideWhoAndWhere(held, "u1", now).location).toEqual({ name: "Wexmoor" });
    expect(hideWhoAndWhere(held, "u9", new Date("2026-10-30T09:31:00Z")).location).toEqual({ name: "Wexmoor" });
  });
});

describe("posting anonymously", () => {
  it("shows nobody in the feeds, is off the author's profile and record, and is theirs to them", async () => {
    resetLimits();
    const ana = await person("ana");
    const reader = await person("reader");
    const id = await report(ana, { anonymous: true });
    const forReader = (await feed({ tab: "breaking", viewerId: reader })).posts.find((post) => post.id === id)!;
    expect(forReader.author.displayName).toBe(ANONYMOUS_NAME);
    expect(forReader.author.id).toBe("");
    expect((await feed({ tab: "breaking", viewerId: ana })).posts.find((post) => post.id === id)!.author.id).toBe(ana);
    expect((await profilePosts(ana)).map((post) => post.id)).not.toContain(id);
    expect((await profilePosts(ana, 0, true)).map((post) => post.id)).toContain(id);
    expect((await reporterRecord(ana)).reports).toBe(0);
  });
  it("is the default for someone who chose it, and their own replies in its thread are anonymous too", async () => {
    resetLimits();
    const ana = await person("ana", { anonymousByDefault: true });
    const ben = await person("ben");
    const id = await report(ana);
    expect((await db.post.findUniqueOrThrow({ where: { id } })).anonymous).toBe(true);
    const own = await reply(ana, id, "An update: the footbridge is open.");
    const theirs = await reply(ben, id);
    expect((await db.post.findUniqueOrThrow({ where: { id: own.id } })).anonymous).toBe(true);
    expect((await db.post.findUniqueOrThrow({ where: { id: theirs.id } })).anonymous).toBe(false);
    // (ben's reply tells nobody who answered; ana's answer to ben does not say it was ana)
    await reply(ana, theirs.id, "Yes, since noon.");
    const told = await db.notification.findFirstOrThrow({ where: { userId: ben, kind: "REPLY" } });
    expect(told.actorId).toBeNull();
  });
});

describe("the place's delay", () => {
  it("keeps a post off its place's list and the map until its place may be shown", async () => {
    resetLimits();
    const ana = await person("ana");
    const id = await report(ana, { placeDelay: 60 });
    const post = await db.post.findUniqueOrThrow({ where: { id }, select: { placeShownAt: true, locationId: true } });
    expect(post.placeShownAt!.getTime()).toBeGreaterThan(Date.now() + 59 * 60_000);
    await db.location.update({ where: { id: post.locationId! }, data: { latitude: 51.4, longitude: -1.2 } });
    expect((await placePosts(post.locationId!)).map((one) => one.id)).not.toContain(id);
    expect((await mapNews()).map((one) => one.id)).not.toContain(id);
    expect((await feed({ tab: "breaking", viewerId: null })).posts.find((one) => one.id === id)!.location).toBeNull();
    await db.post.update({ where: { id }, data: { placeShownAt: new Date(Date.now() - 1000) } });
    expect((await placePosts(post.locationId!)).map((one) => one.id)).toContain(id);
    expect((await mapNews()).map((one) => one.id)).toContain(id);
  });
});

describe("hiding a post", () => {
  it("takes it out of everyone's sight until its author shows it again", async () => {
    resetLimits();
    const ana = await person("ana");
    const other = await person("other");
    const id = await report(ana);
    await expect(hidePost(other, id)).rejects.toThrow();
    await hidePost(ana, id);
    expect((await feed({ tab: "breaking", viewerId: null })).posts.map((post) => post.id)).not.toContain(id);
    expect((await hiddenPosts(ana)).map((post) => post.id)).toEqual([id]);
    await showPost(ana, id);
    expect((await feed({ tab: "breaking", viewerId: null })).posts.map((post) => post.id)).toContain(id);
  });
});

describe("comments held for the reporter's approval", () => {
  it("are held for each reason, never a challenge, and seen only by their writer and the reporter", async () => {
    resetLimits();
    const ana = await person("ana", { approveComments: true });
    const ben = await person("ben");
    const reader = await person("reader");
    const id = await report(ana);
    const held = await reply(ben, id);
    expect(held.waiting).toBe(true);
    expect(await holdFor(ana, ben, "anything", { challenge: true })).toBeNull();
    expect((await commentsOn(id, reader))!.comments.map((one) => one.id)).not.toContain(held.id);
    expect((await commentsOn(id, ben))!.comments.find((one) => one.id === held.id)?.waiting).toBe(true);
    expect((await commentsOn(id, ana))!.comments.find((one) => one.id === held.id)?.body).toBe("Is the footbridge open?");
    await approveComment(ana, held.id);
    expect((await commentsOn(id, reader))!.comments.map((one) => one.id)).toContain(held.id);
    expect(await db.notification.count({ where: { userId: ana, kind: "REPLY", postId: held.id } })).toBe(1);
    const declined = await reply(ben, id, "Another question.");
    await declineComment(ana, declined.id);
    expect(await db.post.count({ where: { id: declined.id } })).toBe(0);
  });
  it("from someone restricted, or someone who does not follow during Limits, or with a held word", async () => {
    resetLimits();
    const ana = await person("ana", { hiddenCommentWords: "liar, fake" });
    const ben = await person("ben");
    const cat = await person("cat");
    expect(await holdFor(ana, ben, "A fair question")).toBeNull();
    expect(await holdFor(ana, ben, "You are a LIAR")).toBe("words");
    await toggleRestrict(ana, ben);
    expect(await holdFor(ana, ben, "A fair question")).toBe("restricted");
    expect(await mayStartConversation(ben, ana)).toBe(false);
    await setLimits(ana, 3);
    expect(await holdFor(ana, cat, "A fair question")).toBe("limits");
    expect(await mayStartConversation(cat, ana)).toBe(false);
    await db.follow.create({ data: { followerId: cat, userId: ana } });
    expect(await holdFor(ana, cat, "A fair question")).toBeNull();
    expect(await mayStartConversation(cat, ana)).toBe(true);
  });
  it("can be removed by the reporter, saying so; never a challenge", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const id = await report(ana);
    const said = await reply(ben, id, "Rude words here.");
    // (answered, so that the place where it was is still shown)
    await reply(ben, said.id, "An answer to it.");
    await expect(removeComment(ben, said.id)).rejects.toThrow();
    await removeComment(ana, said.id);
    const shown = (await commentsOn(id, null))!.comments.find((one) => one.id === said.id)!;
    expect(shown.gone).toBe("Removed by the reporter whose post this is.");
  });
});

describe("the panic button", () => {
  it("does what was chosen: hides the last day's posts, tells emergency contacts, signs out everywhere", async () => {
    resetLimits();
    const ana = await person("ana");
    const friend = await person("friend");
    const old = await report(ana);
    await db.post.update({ where: { id: old }, data: { createdAt: new Date(Date.now() - 3 * 86_400_000) } });
    const recent = await report(ana);
    const friendName = (await db.user.findUniqueOrThrow({ where: { id: friend } })).username!;
    await addContact(ana, `@${friendName}`);
    expect(await db.notification.count({ where: { userId: friend, kind: "EMERGENCY_CONTACT" } })).toBe(1);
    await db.session.create({ data: { sessionToken: `panic-${ana}`, userId: ana, expires: new Date(Date.now() + 86_400_000) } });
    expect(await panic(ana)).toEqual({ hidden: 1, told: 1, signedOut: true });
    expect((await db.post.findUniqueOrThrow({ where: { id: recent } })).removalReason).toBe("HIDDEN");
    expect((await db.post.findUniqueOrThrow({ where: { id: old } })).removedAt).toBeNull();
    expect(await db.notification.count({ where: { userId: friend, kind: "PANIC", actorId: ana } })).toBe(1);
    expect(await db.session.count({ where: { userId: ana } })).toBe(0);
  });
  it("does only what is left switched on, and says so", async () => {
    resetLimits();
    const ana = await person("ana", { panicHide: false, panicSignOut: false });
    await report(ana);
    expect(await panic(ana)).toEqual({ hidden: 0, told: 0, signedOut: false });
    expect(panicDoes({ panicHide: true, panicTell: true, panicSignOut: true }, 2)).toBe("Hold it for a moment: it hides your posts of the last 24 hours, tells your 2 emergency contacts, signs you out everywhere and locks the app if you set a lock.");
    expect(panicDoes({ panicHide: false, panicTell: true, panicSignOut: false }, 0)).toBe("Hold it for a moment: it locks the app if you set a lock.");
  });
  it("takes emergency contacts who are on WePeep, up to three, never oneself", async () => {
    resetLimits();
    const ana = await person("ana");
    const anaName = (await db.user.findUniqueOrThrow({ where: { id: ana } })).username!;
    await expect(addContact(ana, anaName)).rejects.toBeInstanceOf(SafetyError);
    await expect(addContact(ana, "nobody_by_this_name")).rejects.toBeInstanceOf(SafetyError);
    for (const name of ["one", "two", "three"]) await addContact(ana, (await db.user.findUniqueOrThrow({ where: { id: await person(name) } })).username!);
    await expect(addContact(ana, (await db.user.findUniqueOrThrow({ where: { id: await person("four") } })).username!)).rejects.toThrow(/3 emergency contacts/);
  });
});

describe("complaints and the right of reply", () => {
  it("are decided by a moderator; a reply published shows with the post, one declined is not kept", async () => {
    resetLimits();
    const ana = await person("ana");
    const moderator = await person("moderator", { role: "MODERATOR" });
    const id = await report(ana);
    await expect(fileComplaint({ postId: id, kind: "RIGHT_OF_REPLY", name: "Wexmoor Council", contact: "not an address", details: "The bridge was closed for safety checks." })).rejects.toBeInstanceOf(ComplaintError);
    const asked = await fileComplaint({ postId: id, kind: "RIGHT_OF_REPLY", name: "Wexmoor Council", contact: "press@example.test", details: "The bridge was closed for safety checks.", replyText: "The bridge reopens on Friday after its checks." });
    await expect(decideComplaint(ana, asked, { done: true, decision: "Published.", publishReply: true })).rejects.toBeInstanceOf(ComplaintError);
    await decideComplaint(moderator, asked, { done: true, decision: "Your reply is shown with the post.", publishReply: true });
    expect((await repliesOn(id)).map((one) => one.replyText)).toEqual(["The bridge reopens on Friday after its checks."]);
    const declined = await fileComplaint({ postId: id, kind: "RIGHT_OF_REPLY", name: "Someone", contact: "s@example.test", details: "I want to say something too.", replyText: "Something else entirely." });
    await decideComplaint(moderator, declined, { done: false, decision: "It does not name you." });
    expect((await db.complaint.findUniqueOrThrow({ where: { id: declined } })).replyText).toBeNull();
    const blur = await fileComplaint({ postId: id, kind: "SHOWN_IN_IT", name: "Pat", contact: "pat@example.test", details: "I am the cyclist in the second picture." });
    await decideComplaint(moderator, blur, { done: true, decision: "The reporter was asked to blur you.", askBlur: true });
    expect(await db.notification.count({ where: { userId: ana, kind: "BLUR_ASKED", postId: id } })).toBe(1);
  });
});

describe("what the law sets the rules of (the owner, 13 November 2026)", () => {
  const notice = { work: "My photo of the Wexmoor footbridge, on my own site.", address: "1 Mill Lane, Wexmoor", goodFaith: true, accurate: true, signature: "Pat Example" };

  it("an intimate image is due within 48 hours, first for moderators, and upheld it is taken down for that reason", async () => {
    resetLimits();
    const ana = await person("ana");
    const moderator = await person("moderator", { role: "MODERATOR" });
    const id = await report(ana);
    const now = new Date();
    const asked = await fileComplaint({ postId: id, kind: "INTIMATE_IMAGE", name: "Sam", contact: "sam@example.test", details: "The second picture shows me without my consent." }, now);
    const saved = await db.complaint.findUniqueOrThrow({ where: { id: asked } });
    expect(saved.dueAt!.getTime() - now.getTime()).toBe(48 * 3_600_000);
    await decideComplaint(moderator, asked, { done: true, decision: "Taken down: it was shared without consent." });
    expect(await db.post.findUniqueOrThrow({ where: { id }, select: { removalReason: true, removedAt: true } })).toMatchObject({ removalReason: "INTIMATE_IMAGE", removedAt: expect.any(Date) });
  });

  it("a copyright notice counts only with its statements; upheld it takes the post down, and a counter-notice puts it back after its days", async () => {
    resetLimits();
    const ana = await person("ana");
    const moderator = await person("moderator", { role: "MODERATOR" });
    const id = await report(ana);
    const base = { postId: id, kind: "COPYRIGHT", name: "Pat Example", contact: "pat@example.test", details: "The photo in this post is mine, taken from my site." };
    await expect(fileComplaint(base)).rejects.toBeInstanceOf(ComplaintError);
    await expect(fileComplaint({ ...base, statements: { ...notice, accurate: false } })).rejects.toThrow(/penalty of perjury/);
    const sent = await fileComplaint({ ...base, statements: notice });
    await decideComplaint(moderator, sent, { done: true, decision: "Taken down on the photographer's notice." });
    expect((await db.post.findUniqueOrThrow({ where: { id }, select: { removalReason: true } })).removalReason).toBe("COPYRIGHT");
    expect(await copyrightStrikes(ana)).toBe(1);
    // (its reporter answers; someone else cannot)
    const counter = { postId: id, name: "Ana Example", details: "I took this photo myself, from the bridge.", statements: { address: "2 Mill Lane, Wexmoor", goodFaith: true, accurate: true, consent: true, signature: "Ana Example" } };
    await expect(fileCounterNotice(moderator, counter)).rejects.toBeInstanceOf(ComplaintError);
    await expect(fileCounterNotice(ana, { ...counter, statements: { ...counter.statements, consent: false } })).rejects.toThrow(/court/);
    const answered = new Date();
    const counterId = await fileCounterNotice(ana, counter, answered);
    // (not before its days are over; then back up)
    await expect(decideComplaint(moderator, counterId, { done: true, decision: "Back up after the counter-notice." }, answered)).rejects.toThrow(/go back up from/);
    await decideComplaint(moderator, counterId, { done: true, decision: "Back up after the counter-notice." }, new Date(answered.getTime() + 15 * 86_400_000));
    expect((await db.post.findUniqueOrThrow({ where: { id }, select: { removedAt: true } })).removedAt).toBeNull();
  });

  it("child sexual abuse material is taken down for good, its files kept and served to nobody, and waits to be reported", async () => {
    resetLimits();
    const ana = await person("ana");
    const moderator = await person("moderator", { role: "MODERATOR" });
    const file = await db.mediaAsset.create({ data: { uploaderId: ana, kind: "IMAGE", status: "READY", storageKey: `test/child-safety-${Date.now()}.jpg`, mimeType: "image/jpeg", bytes: 10, sha256: "0".repeat(64) }, select: { id: true, storageKey: true } });
    const id = await report(ana, { mediaIds: [file.id] });
    await takeDown({ id: moderator, role: "MODERATOR" }, { postId: id, kind: "CHILD_SAFETY", resolution: "It shows the abuse of a child, described here in detail." });
    const post = await db.post.findUniqueOrThrow({ where: { id }, select: { removalReason: true, removalNote: true } });
    // (the public record says nothing more than that)
    expect(post).toEqual({ removalReason: "CHILD_SAFETY", removalNote: CHILD_SAFETY_NOTE });
    const [waiting] = (await reportsToMake()).filter((one) => one.postId === id);
    expect(waiting.storageKeys).toEqual([file.storageKey]);
    expect(waiting.keepUntil.getTime() - Date.now()).toBeGreaterThan(364 * 86_400_000);
    expect([...(await keptForChildSafety([file.storageKey, "test/another.jpg"]))]).toEqual([file.storageKey]);
    await expect(restorePost({ id: moderator, role: "MODERATOR" }, { postId: id, resolution: "A mistake, put it back up." })).rejects.toThrow(/never put back up/);
    // (a moderator writes down the CyberTipline's number; nobody else)
    await expect(recordReportNumber({ id: ana, role: "MEMBER" }, waiting.id, "123456789")).rejects.toThrow();
    await expect(recordReportNumber({ id: moderator, role: "MODERATOR" }, waiting.id, "not a number!")).rejects.toThrow();
    await recordReportNumber({ id: moderator, role: "MODERATOR" }, waiting.id, "123456789");
    expect((await reportsToMake()).some((one) => one.id === waiting.id)).toBe(false);
  });
});

describe("the evidence file", () => {
  it("is its reporter's alone, with its change record", async () => {
    resetLimits();
    const ana = await person("ana");
    const other = await person("other");
    const id = await report(ana);
    await db.postRevision.create({ data: { postId: id, headline: "Bridge closed", body: "The bridge was closed.", correction: true, note: "The time was wrong." } });
    expect(await evidenceFile(id, other, "https://example.test")).toBeNull();
    const file = (await evidenceFile(id, ana, "https://example.test"))!;
    expect(file.post.address).toBe(`https://example.test/post/${id}`);
    expect(file.post.place?.name).toBe("Wexmoor");
    expect(file.changeRecord).toEqual([expect.objectContaining({ correction: true, note: "The time was wrong." })]);
  });
});

describe("sign-ins", () => {
  it("are listed by a mark that is not the token, and ended one by one", async () => {
    const ana = await person("ana");
    const later = new Date(Date.now() + 86_400_000);
    await db.session.createMany({ data: [{ sessionToken: `here-${ana}`, userId: ana, expires: later }, { sessionToken: `there-${ana}`, userId: ana, expires: later }] });
    const listed = await signInsOf(ana, `here-${ana}`);
    expect(listed).toHaveLength(2);
    expect(listed.filter((one) => one.here)).toHaveLength(1);
    expect(JSON.stringify(listed)).not.toContain(`there-${ana}`);
    expect(await endSignIn(ana, sessionMark(`there-${ana}`))).toBe(true);
    expect(await endSignIn(await person("other"), sessionMark(`here-${ana}`))).toBe(false);
    expect(await db.session.count({ where: { userId: ana } })).toBe(1);
  });
});

describe("quiet hours and wellbeing", () => {
  it("quiet hours run in the person's own time, over midnight too", () => {
    const at = new Date("2026-10-30T23:30:00Z");
    expect(inQuietHours({ quietFrom: 22, quietTo: 7, quietZone: "UTC" }, at)).toBe(true);
    expect(inQuietHours({ quietFrom: 22, quietTo: 7, quietZone: "UTC" }, new Date("2026-10-30T12:00:00Z"))).toBe(false);
    // (23:30 in London's autumn is 00:30 in Lagos)
    expect(inQuietHours({ quietFrom: 0, quietTo: 6, quietZone: "Africa/Lagos" }, at)).toBe(true);
    expect(inQuietHours({ quietFrom: null, quietTo: null, quietZone: null }, at)).toBe(false);
    expect(inQuietHours({ quietFrom: 22, quietTo: 7, quietZone: "Not/AZone" }, at)).toBe(true);
  });
  it("wellbeing says the limit once, a break each interval, and offers Calm mode after a lot of hard news", () => {
    const choices = { limit: 30, breakEvery: 15, checkIn: true };
    expect(dueNote(choices, { seconds: 29 * 60, heavy: 0, run: 14 * 60, said: [] }, false)).toBeNull();
    expect(dueNote(choices, { seconds: 30 * 60, heavy: 0, run: 0, said: [] }, false)?.key).toBe("limit");
    expect(dueNote(choices, { seconds: 30 * 60, heavy: 0, run: 15 * 60, said: ["limit"] }, false)?.key).toBe("break-1");
    expect(dueNote(choices, { seconds: 31 * 60, heavy: 0, run: 16 * 60, said: ["limit", "break-1"] }, false)).toBeNull();
    expect(dueNote(choices, { seconds: 31 * 60, heavy: HEAVY_MINUTES * 60, run: 0, said: ["limit"] }, false)?.key).toBe("heavy");
    expect(dueNote(choices, { seconds: 31 * 60, heavy: HEAVY_MINUTES * 60, run: 0, said: ["limit"] }, true)).toBeNull();
  });
});
