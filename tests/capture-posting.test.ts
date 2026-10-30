// Capture and posting (the news app spec, batch 6; docs/features/clips-and-camera.md): words on a video (captions and
// labels), footage in response to a post (who may, and its event), co-authors, and describing a post's pictures after
// it is posted. Against a real (temporary) database. People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { profilePosts, feed } = await import("@/lib/posts/queries");
const { readWords, wordsWithin, webVtt, wordsAt, WORDS_MAX } = await import("@/lib/media/video-words");
const { answerInvitation, inviteCollaborator, removeCollaborator, CollabError, COLLABORATORS_MAX } = await import("@/lib/posts/collaborators");
const { describeFiles } = await import("@/lib/posts/manage");
const { startEvent } = await import("@/lib/events");
const { resetLimits } = await import("@/lib/moderation/limits");

let made = 0;
async function person(name: string, data: Record<string, unknown> = {}): Promise<{ id: string; username: string }> {
  made += 1;
  const username = `${name}_${made}`;
  return db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 7 * 86_400_000), ...data } as never, select: { id: true, username: true } }) as Promise<{ id: string; username: string }>;
}
/** A picture of theirs as the site keeps one, ready to post (the file itself is not needed here). */
async function picture(uploaderId: string): Promise<string> {
  made += 1;
  return (await db.mediaAsset.create({ data: { uploaderId, kind: "IMAGE", status: "READY", storageKey: `test/${made}.jpg`, mimeType: "image/jpeg", bytes: 10, sha256: `sha-${made}`, width: 10, height: 10 }, select: { id: true } })).id;
}
let words = 0;
async function report(authorId: string, extra: Record<string, unknown> = {}): Promise<string> {
  words += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `Flooding on Quay Road, report ${words}`, body: `The river came over Quay Road at ${words} past six.`, place: "Harrowby", ...extra } as never)).id;
}
const footage = async (authorId: string, quoteOfId: string) => createPost(authorId, { type: "FOOTAGE", body: "The same water, from the bridge.", mediaIds: [await picture(authorId)], links: [], claims: [], quoteOfId });

describe("words on a video", () => {
  it("are read as sent: in order, within the limits, nothing empty or backwards", () => {
    const read = readWords(JSON.stringify([
      { at: 4, until: 6, text: "  Quay   Road, 6 p.m. ", top: true },
      { at: 1, until: 3.04, text: "The water is still rising." },
      { at: 5, until: 5.2, text: "Too short" },
      { at: 2, until: 1, text: "Backwards" },
      { at: 1, until: 2, text: "   " },
      "nonsense",
    ]));
    expect(read).toEqual([
      { at: 1, until: 3, text: "The water is still rising.", top: false },
      { at: 4, until: 6, text: "Quay Road, 6 p.m.", top: true },
    ]);
    expect(readWords("not json")).toBeNull();
    expect(readWords([])).toBeNull();
    expect(readWords(Array.from({ length: WORDS_MAX + 5 }, (_, at) => ({ at, until: at + 1, text: `Line ${at}` })))).toHaveLength(WORDS_MAX);
  });
  it("move with a trim, and stop where the video does", () => {
    const list = [{ at: 1, until: 3, text: "Before the part kept", top: false }, { at: 9, until: 12, text: "Across the start", top: false }, { at: 15, until: 40, text: "Past the end", top: true }];
    expect(wordsWithin(list, { start: 10, end: 20 }, 60)).toEqual([
      { at: 0, until: 2, text: "Across the start", top: false },
      { at: 5, until: 10, text: "Past the end", top: true },
    ]);
    expect(wordsWithin(list, null, 20)).toEqual([...list.slice(0, 2), { ...list[2], until: 20 }]);
    expect(wordsWithin(null, null, 20)).toBeNull();
  });
  it("are a WebVTT track, the labels at the top, never markup", () => {
    const vtt = webVtt([{ at: 0.5, until: 2, text: "<b>Flood</b> & more --> here", top: false }, { at: 61, until: 3725.25, text: "Quay Road", top: true }]);
    expect(vtt).toBe(["WEBVTT", "", "1", "00:00:00.500 --> 00:00:02.000", "&lt;b&gt;Flood&lt;/b&gt; &amp; more --&gt; here", "", "2", "00:01:01.000 --> 01:02:05.250 line:8% position:50% align:center", "Quay Road", ""].join("\n"));
    expect(wordsAt([{ at: 1, until: 2, text: "a", top: false }, { at: 1.5, until: 3, text: "b", top: true }], 1.7).map((word) => word.text)).toEqual(["a", "b"]);
  });
});

describe("footage in response", () => {
  it("joins the event of the post it responds to, and is as its reporter allows", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const original = await report(ana.id);
    const event = await startEvent(ana.id, original);
    const answer = await footage(ben.id, original);
    expect((await db.post.findUniqueOrThrow({ where: { id: answer.id } })).incidentId).toBe(event);

    await db.user.update({ where: { id: ana.id }, data: { footageFrom: "FOLLOWING" } });
    await expect(footage(ben.id, original)).rejects.toThrow(`@${ana.username} takes footage in response only from people they follow.`);
    await db.follow.create({ data: { followerId: ana.id, userId: ben.id } });
    await expect(footage(ben.id, original)).resolves.toBeTruthy();

    await db.user.update({ where: { id: ana.id }, data: { footageFrom: "NOBODY" } });
    await expect(footage(ben.id, original)).rejects.toBeInstanceOf(PostError);
    // (a quote with no footage is not a response with footage)
    await expect(createPost(ben.id, { type: "REPORT", headline: "On the flood", body: "The council says the barrier failed.", mediaIds: [], links: [], claims: [], quoteOfId: original })).resolves.toBeTruthy();
  });
  it("never names the reporter of an anonymous post that refuses it", async () => {
    resetLimits();
    const ana = await person("ana", { footageFrom: "NOBODY" });
    const ben = await person("ben");
    const original = await report(ana.id, { anonymous: true });
    await expect(footage(ben.id, original)).rejects.toThrow("The person who posted it does not take footage in response.");
  });
});

describe("co-authors", () => {
  it("are asked, accept, and the post is on their profile too, saying so", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const cat = await person("cat");
    const id = await report(ana.id);
    await expect(inviteCollaborator(ben.id, id, cat.username)).rejects.toBeInstanceOf(CollabError);
    await inviteCollaborator(ana.id, id, `@${ben.username}`);
    expect(await db.notification.count({ where: { userId: ben.id, kind: "COLLAB_INVITE", postId: id } })).toBe(1);
    expect((await profilePosts(ben.id)).map((post) => post.id)).not.toContain(id);
    await answerInvitation(ben.id, id, true);
    expect(await db.notification.count({ where: { userId: ana.id, kind: "COLLAB_ACCEPTED", postId: id } })).toBe(1);
    expect((await profilePosts(ben.id)).map((post) => post.id)).toContain(id);
    const card = (await feed({ tab: "breaking", viewerId: null })).posts.find((post) => post.id === id)!;
    expect(card.collaborators.map((one) => one.user.username)).toEqual([ben.username]);
    // (declined: the invitation goes; left: off their profile)
    await inviteCollaborator(ana.id, id, cat.username);
    await answerInvitation(cat.id, id, false);
    expect(await db.postCollaborator.count({ where: { postId: id, userId: cat.id } })).toBe(0);
    await removeCollaborator(ben.id, id, ben.id);
    expect((await profilePosts(ben.id)).map((post) => post.id)).not.toContain(id);
  });
  it("are never on an anonymous post, and a post has three at most", async () => {
    resetLimits();
    const ana = await person("ana");
    const hidden = await report(ana.id, { anonymous: true });
    const ben = await person("ben");
    await expect(inviteCollaborator(ana.id, hidden, ben.username)).rejects.toThrow(/Anonymous source/);
    const id = await report(ana.id);
    for (let at = 0; at < COLLABORATORS_MAX; at += 1) await inviteCollaborator(ana.id, id, (await person(`co${at}`)).username);
    await expect(inviteCollaborator(ana.id, id, ben.username)).rejects.toThrow(/3 co-authors/);
  });
});

describe("describing a post's pictures after it is posted", () => {
  it("is for its author, changes no wording, and says nothing new on the post", async () => {
    resetLimits();
    const ana = await person("ana");
    const ben = await person("ben");
    const file = await picture(ana.id);
    const post = await createPost(ana.id, { type: "FOOTAGE", body: "The bridge at dawn.", mediaIds: [file], links: [], claims: [] });
    await expect(describeFiles(ben.id, post.id, { [file]: "Not theirs to say" })).rejects.toBeInstanceOf(PostError);
    expect(await describeFiles(ana.id, post.id, { [file]: "  Water   up to the bridge's arches, at dawn  " })).toBe(1);
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: file } })).altText).toBe("Water up to the bridge's arches, at dawn");
    expect(await describeFiles(ana.id, post.id, { [file]: "Water up to the bridge's arches, at dawn" })).toBe(0);
    expect((await db.post.findUniqueOrThrow({ where: { id: post.id } })).editedAt).toBeNull();
    expect(await describeFiles(ana.id, post.id, { [file]: "" })).toBe(1);
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: file } })).altText).toBeNull();
  });
});
