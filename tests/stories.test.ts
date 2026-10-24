// Stories (lib/stories/index.ts; the owner, 22 October 2026), against a real (temporary) database. What must hold: a story is a
// picture, a video or words, up for a day; its author and the people who follow them see it, and nobody else (not
// someone blocked either way); the Inbox's row puts what is new first, and someone muted is not in it; a story seen is
// noted once, its count going up for others only; a like tells its author, and only its author sees the counts; an
// answer is a private message saying it answered a story; a duet plays beside the story it answers while that one is
// up; and a day on, the story is gone, while a story that is up keeps its file from the sweep of unused files. The
// people are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { StoryError, createStory, deleteStory, expireStories, hasStories, likeStory, maySee, replyToStory, seeStory, storiesOf, storyRow, storyToAnswer } = await import("@/lib/stories");
const { STORY_HOURS, promptFor, PROMPTS } = await import("@/lib/stories/rules");
const { toggleFollow } = await import("@/lib/posts/votes");
const { setBlocked } = await import("@/lib/messages");
const { toggleMute } = await import("@/lib/moderation/mutes");
const { housekeeping } = await import("@/lib/site/housekeeping");

let made = 0;
const person = async (name: string) => {
  made += 1;
  return (await db.user.create({ data: { email: `${name}-${made}@example.test`, username: `${name}_${made}` }, select: { id: true, username: true } })) as { id: string; username: string };
};
/** A picture uploaded by `owner`, as the site keeps one (no file is needed for these rules). */
const picture = async (owner: string, createdAt = new Date()) =>
  (await db.mediaAsset.create({ data: { uploaderId: owner, kind: "IMAGE", status: "READY", storageKey: `test/${owner}/${(made += 1)}.jpg`, mimeType: "image/jpeg", bytes: 100, sha256: `sha-${made}`, createdAt }, select: { id: true } })).id;

describe("stories", () => {
  it("are seen by their author and the people who follow them, and by nobody else", async () => {
    const author = await person("teller");
    const follower = await person("follower");
    const stranger = await person("stranger");
    await toggleFollow(follower.id, { userId: author.id });
    const story = await createStory(author.id, { text: "Fog on the river this morning." });

    expect([await maySee(author.id, author.id), await maySee(follower.id, author.id), await maySee(stranger.id, author.id)]).toEqual([true, true, false]);
    expect((await storiesOf(follower.id, author.username))?.stories.map((one) => one.id)).toEqual([story.id]);
    expect(await storiesOf(stranger.id, author.username)).toBeNull();
    // blocked either way: not seen
    await setBlocked(author.id, follower.id, true);
    expect(await storiesOf(follower.id, author.username)).toBeNull();
    await setBlocked(author.id, follower.id, false);
    expect(await maySee(follower.id, author.id)).toBe(true);   // (unblocked: the follow was kept all along)
  });

  it("are a picture, a video or words: never nothing, never someone else's file, never a file used already", async () => {
    const author = await person("maker");
    const other = await person("other");
    await expect(createStory(author.id, {})).rejects.toBeInstanceOf(StoryError);
    await expect(createStory(author.id, { mediaId: await picture(other.id) })).rejects.toBeInstanceOf(StoryError);
    const file = await picture(author.id);
    const first = await createStory(author.id, { mediaId: file, text: "Over the bridge." });
    await expect(createStory(author.id, { mediaId: file })).rejects.toBeInstanceOf(StoryError);
    const kept = await db.story.findUniqueOrThrow({ where: { id: first.id } });
    expect(kept.expiresAt.getTime() - kept.createdAt.getTime()).toBe(STORY_HOURS * 3_600_000);
    expect(kept.background).toBeNull();   // (a colour is for words alone)
    // words alone stand on one of the colours, whatever was asked
    const words = await createStory(author.id, { text: "Hello", background: "url(evil)" });
    expect((await db.story.findUniqueOrThrow({ where: { id: words.id } })).background).toBe("#038245");
  });

  it("put what is new first in the row, leave out who is muted, and count each viewing once, never the author's own", async () => {
    const watcher = await person("watcher");
    const older = await person("older");
    const newer = await person("newer");
    const muted = await person("muted");
    for (const one of [older, newer, muted]) await toggleFollow(watcher.id, { userId: one.id });
    const seenOne = await createStory(older.id, { text: "One" }, new Date(Date.now() - 60_000));
    await createStory(newer.id, { text: "Two" });
    await createStory(muted.id, { text: "Three" });
    await toggleMute(watcher.id, muted.id);

    let row = await storyRow(watcher.id);
    expect(row.people.map((one) => one.username)).toEqual([newer.username, older.username]);
    expect(row.people.every((one) => one.unseen)).toBe(true);
    await seeStory(watcher.id, seenOne.id);
    await seeStory(watcher.id, seenOne.id);
    row = await storyRow(watcher.id);
    expect(row.people.map((one) => [one.username, one.unseen])).toEqual([[newer.username, true], [older.username, false]]);
    expect(await hasStories(watcher.id, older.id)).toBe("seen");
    expect(await hasStories(watcher.id, newer.id)).toBe("new");
    await seeStory(older.id, seenOne.id);   // (its author's own looking)
    expect((await db.story.findUniqueOrThrow({ where: { id: seenOne.id } })).views).toBe(1);
    // the counts are for its author alone
    expect((await storiesOf(older.id, older.username))?.stories[0].views).toBe(1);
    expect((await storiesOf(watcher.id, older.username))?.stories[0].views).toBeNull();
  });

  it("tell their author of a like, and take an answer as a private message that says it answered a story", async () => {
    const author = await person("liked");
    const fan = await person("fan");
    await toggleFollow(fan.id, { userId: author.id });
    const story = await createStory(author.id, { text: "The market is open late tonight." });
    expect(await likeStory(fan.id, story.id)).toBe(true);
    expect(await db.notification.count({ where: { userId: author.id, kind: "STORY_LIKE", actorId: fan.id } })).toBe(1);
    expect((await storiesOf(author.id, author.username))?.stories[0].likes).toBe(1);
    expect(await likeStory(fan.id, story.id)).toBe(false);

    const sent = await replyToStory(fan.id, story.id, "How late?");
    const message = await db.message.findFirstOrThrow({ where: { conversationId: sent.conversationId } });
    expect([message.body, message.storyId]).toEqual(["How late?", story.id]);
    await expect(replyToStory(author.id, story.id, "Me")).rejects.toBeInstanceOf(StoryError);
  });

  it("let a duet answer a story beside it, while that one is up", async () => {
    const first = await person("first");
    const second = await person("second");
    const viewer = await person("viewer");
    await toggleFollow(second.id, { userId: first.id });
    for (const one of [first, second]) await toggleFollow(viewer.id, { userId: one.id });
    const original = await createStory(first.id, { text: "Sing along." });
    expect((await storyToAnswer(second.id, original.id))?.by).toBe(`@${first.username}`);
    const duet = await createStory(second.id, { text: "Singing.", duetOfId: original.id });
    let shown = (await storiesOf(viewer.id, second.username))!.stories.find((one) => one.id === duet.id)!;
    expect([shown.duetOf?.id, shown.duetGone]).toEqual([original.id, false]);
    await deleteStory(first.id, original.id);
    shown = (await storiesOf(viewer.id, second.username))!.stories.find((one) => one.id === duet.id)!;
    expect([shown.duetOf, shown.duetGone]).toEqual([null, true]);
    // nobody duets a story they may not see
    const outsider = await person("outsider");
    const another = await createStory(first.id, { text: "Again." });
    await expect(createStory(outsider.id, { text: "Me too.", duetOfId: another.id })).rejects.toBeInstanceOf(StoryError);
  });

  it("are gone a day on, and keep their files from the sweep while they are up", async () => {
    const author = await person("daily");
    const longAgo = new Date(Date.now() - 2 * 86_400_000);
    const upFile = await picture(author.id, longAgo);
    const up = await createStory(author.id, { mediaId: upFile });
    const goneFile = await picture(author.id, longAgo);
    const gone = await createStory(author.id, { mediaId: goneFile }, new Date(Date.now() - (STORY_HOURS + 1) * 3_600_000));
    const swept = await housekeeping();
    expect(swept.stories).toBe(1);
    expect(await db.story.findUnique({ where: { id: gone.id } })).toBeNull();
    expect(await db.story.findUnique({ where: { id: up.id } })).not.toBeNull();
    expect(await db.mediaAsset.findUnique({ where: { id: upFile } })).not.toBeNull();
    expect(await db.mediaAsset.findUnique({ where: { id: goneFile } })).toBeNull();
    expect(await expireStories()).toBe(0);
  });
});

describe("the thought cloud over one's own picture", () => {
  it("says a new line each day, the same for everyone that day", () => {
    const day = new Date("2026-10-22T09:00:00Z");
    const later = new Date("2026-10-22T21:00:00Z");
    const next = new Date("2026-10-23T09:00:00Z");
    expect(promptFor(day)).toBe(promptFor(later));
    expect(promptFor(day)).not.toBe(promptFor(next));
    expect(PROMPTS).toContain(promptFor(day));
    expect(PROMPTS).toContain("What's on your mind?");
  });
});
