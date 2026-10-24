// Clips: pictures and short videos (two minutes at most), read one after another. The rules that must hold: a clip is
// one picture or one short video, checked against the file as the site stored it; it is a post like any other (removed
// ones, replies and files still being worked on are never in the feed); and the feed is in the order things happened,
// a page at a time.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-clips-storage-"));
delete process.env.C2PA_SIGN_CERT;
delete process.env.C2PA_SIGN_KEY;
const { db } = await import("@/lib/db");
const { clipById, clipFeed } = await import("@/lib/clips");
const { CLIP_MAX_SECONDS, CLIPS_PER_PAGE } = await import("@/lib/clips/rules");
const { saveUpload } = await import("@/lib/media/upload");
const { noticeFor } = await import("@/lib/outbox/logic");
const { createPost, PostError } = await import("@/lib/posts/create");
const { toggleFollow, toggleLike, toggleRepost } = await import("@/lib/posts/votes");
const { setHomePlace } = await import("@/lib/places/home");

let work: string;
let reporter: string;
let neighbour: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-clips-test-"));
  reporter = (await db.user.create({ data: { email: "reporter@example.test", username: "field_reporter" }, select: { id: true } })).id;
  neighbour = (await db.user.create({ data: { email: "neighbour@example.test", username: "next_door" }, select: { id: true } })).id;
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

/** A video of the given length, as a phone's recorder writes one. */
async function video(seconds: number, name = `clip-${seconds}.mp4`): Promise<Buffer> {
  const file = path.join(work, name);
  const made = spawnSync(ffmpegPath as string, ["-hide_banner", "-y", "-f", "lavfi", "-i", `testsrc=s=72x128:d=${seconds}:r=5`, "-c:v", "libx264", "-pix_fmt", "yuv420p", file]);
  expect(made.status, made.stderr?.toString().slice(-300)).toBe(0);
  return readFile(file);
}

/** Uploads a video and posts it as a clip. */
async function postClip(author: string, caption: string, options: { seconds?: number; place?: string; genre?: string } = {}) {
  const upload = await saveUpload(author, await video(options.seconds ?? 2));
  return createPost(author, { type: "FOOTAGE", body: caption, place: options.place, clip: true, mediaIds: [upload.id], links: [], claims: [], ...(options.genre ? { genre: options.genre } : {}) });
}

describe("posting a clip", () => {
  it("takes one short video and a line about it, and is a post like any other", async () => {
    const made = await postClip(reporter, "The footbridge is closed again.", { place: "Quarry Lane" });
    const post = await db.post.findUniqueOrThrow({ where: { id: made.id }, include: { media: true, location: true } });
    expect([post.clip, post.type, post.body, post.location?.name]).toEqual([true, "FOOTAGE", "The footbridge is closed again.", "Quarry Lane"]);
    expect(post.media.map((file) => [file.kind, file.status])).toEqual([["VIDEO", "READY"]]);
    expect(post.media[0].durationSeconds).toBeGreaterThan(1);
    expect(post.media[0].metadataStripped).toBe(true);   // (through the same door as every upload)
  }, 60_000);

  it("is refused when the video is longer than two minutes, by the file as the site stored it, without saying the limit", async () => {
    expect(CLIP_MAX_SECONDS).toBe(120);
    const long = await saveUpload(reporter, await video(CLIP_MAX_SECONDS + 5, "long.mp4"));
    const refused = createPost(reporter, { type: "FOOTAGE", body: "Too long.", clip: true, mediaIds: [long.id], links: [], claims: [] });
    await expect(refused).rejects.toThrow("That video is too long for a clip. Post it as a report instead.");
    // the same video is welcome as an ordinary report
    const report = await createPost(reporter, { type: "FOOTAGE", body: "The whole meeting.", mediaIds: [long.id], links: [], claims: [] });
    expect((await db.post.findUniqueOrThrow({ where: { id: report.id } })).clip).toBe(false);
  }, 90_000);

  it("takes a picture as well: one taken with the camera's button, and it is in the feed as a picture", async () => {
    const photo = await saveUpload(reporter, await sharp({ create: { width: 40, height: 30, channels: 3, background: "#468" } }).jpeg().toBuffer());
    const made = await createPost(reporter, { type: "FOOTAGE", body: "The flood line on the wall.", clip: true, mediaIds: [photo.id], links: [], claims: [] });
    expect((await db.post.findUniqueOrThrow({ where: { id: made.id } })).clip).toBe(true);
    const card = (await clipFeed()).clips.find((clip) => clip.id === made.id);
    expect(card?.media).toMatchObject({ id: photo.id, kind: "IMAGE", mimeType: "image/jpeg" });
  }, 60_000);

  it("is refused when it is not one picture or one video: two files, none, a reply, or too many words", async () => {
    const first = await saveUpload(reporter, await video(2, "a.mp4"));
    const second = await saveUpload(reporter, await video(2, "b.mp4"));
    const clip = (mediaIds: string[], more: Record<string, unknown> = {}) => createPost(reporter, { type: "FOOTAGE", body: "What it shows.", clip: true, mediaIds, links: [], claims: [], ...more });
    await expect(clip([first.id, second.id])).rejects.toThrow(/one picture or one video/);
    await expect(clip([])).rejects.toBeInstanceOf(PostError);
    await expect(clip([first.id], { body: "x".repeat(301) })).rejects.toThrow(/300 characters/);
    const parent = await postClip(reporter, "Something to reply to.");
    await expect(clip([first.id], { type: "DEBATE", parentId: parent.id })).rejects.toThrow(/not a reply/);
    expect(await db.post.count({ where: { body: "What it shows." } })).toBe(0);
  }, 90_000);
});

describe("the feed of clips", () => {
  it("is newest first, a page at a time, each clip once, to the end", async () => {
    await db.post.deleteMany({});
    const made: string[] = [];
    for (let number = 1; number <= CLIPS_PER_PAGE + 3; number += 1) {
      const clip = await postClip(reporter, `Clip number ${number}.`);
      // (spaced a minute apart, oldest first, so that the order is not left to chance)
      await db.post.update({ where: { id: clip.id }, data: { createdAt: new Date(Date.UTC(2031, 0, 1, 12, number)) } });
      made.push(clip.id);
    }
    const first = await clipFeed();
    expect(first.clips.map((clip) => clip.id)).toEqual([...made].reverse().slice(0, CLIPS_PER_PAGE));
    expect(first.next).toBe(first.clips[first.clips.length - 1].id);
    const second = await clipFeed({ after: first.next });
    expect(second.clips.map((clip) => clip.id)).toEqual([...made].reverse().slice(CLIPS_PER_PAGE));
    expect(second.next).toBeNull();
    expect((await clipFeed({ after: "no-such-clip" })).clips).toHaveLength(CLIPS_PER_PAGE);   // (a lost place starts again, it does not fail)
    const card = first.clips[0];
    expect(card).toMatchObject({ caption: `Clip number ${CLIPS_PER_PAGE + 3}.`, author: { username: "field_reporter" }, place: null, likes: 0, comments: 0, reposts: 0, liked: false, reposted: false, mine: false });
    expect(card.media).toMatchObject({ kind: "VIDEO", mimeType: "video/mp4" });
  }, 120_000);

  it("leaves out what is not a clip, what was removed, and a video the site is still working on", async () => {
    await db.post.deleteMany({});
    const shown = await postClip(reporter, "Shown.");
    const removed = await postClip(reporter, "Removed.");
    await db.post.update({ where: { id: removed.id }, data: { removedAt: new Date(), removalReason: "SPAM" } });
    const waiting = await postClip(reporter, "Still being blurred.");
    await db.mediaAsset.updateMany({ where: { postId: waiting.id }, data: { status: "PROCESSING" } });
    const upload = await saveUpload(reporter, await video(2, "report.mp4"));
    await createPost(reporter, { type: "FOOTAGE", body: "A report with a video, not a clip.", mediaIds: [upload.id], links: [], claims: [] });
    expect((await clipFeed()).clips.map((clip) => clip.id)).toEqual([shown.id]);
  }, 90_000);

  it("can be read for one place, and says what the person looking has liked", async () => {
    await db.post.deleteMany({});
    const here = await postClip(reporter, "From Quarry Lane.", { place: "Quarry Lane" });
    const there = await postClip(neighbour, "From Harbour Row.", { place: "Harbour Row" });
    expect((await clipFeed({ placeSlug: "quarry-lane" })).clips.map((clip) => clip.id)).toEqual([here.id]);
    expect((await clipFeed({ placeSlug: "nowhere-at-all" })).clips).toEqual([]);
    expect((await clipFeed()).clips.find((clip) => clip.id === there.id)?.place).toEqual({ slug: "harbour-row", name: "Harbour Row" });

    await toggleLike(neighbour, here.id);
    const forNeighbour = (await clipFeed({ viewerId: neighbour })).clips.find((clip) => clip.id === here.id)!;
    const forVisitor = (await clipFeed()).clips.find((clip) => clip.id === here.id)!;
    expect([forNeighbour.likes, forNeighbour.liked, forVisitor.likes, forVisitor.liked]).toEqual([1, true, 1, false]);
    // a like is counted and shown, and moves nothing: the order is still by time
    expect((await clipFeed()).clips.map((clip) => clip.id)).toEqual([there.id, here.id]);
  }, 90_000);

  it("says how many comments and reposts a clip has, whose it is, and moves for neither", async () => {
    await db.post.deleteMany({});
    const older = await postClip(reporter, "The older clip.");
    const newer = await postClip(neighbour, "The newer clip.");
    await db.post.update({ where: { id: older.id }, data: { createdAt: new Date(Date.UTC(2031, 0, 1, 12, 1)) } });
    await db.post.update({ where: { id: newer.id }, data: { createdAt: new Date(Date.UTC(2031, 0, 1, 12, 2)) } });
    // on the older one: a comment, an answer to it, and a comment since removed; and a repost
    const comment = await createPost(neighbour, { type: "DEBATE", body: "Is the road open?", parentId: older.id });
    await createPost(reporter, { type: "DEBATE", body: "Not yet.", parentId: comment.id });
    const gone = await createPost(neighbour, { type: "DEBATE", body: "Removed since.", parentId: older.id });
    await db.post.update({ where: { id: gone.id }, data: { removedAt: new Date(), removalReason: "SPAM" } });
    expect(await toggleRepost(neighbour, older.id)).toBe(true);
    expect(await toggleRepost(reporter, older.id)).toBe(false);   // (nobody reposts their own)

    const seenBy = async (viewerId: string | null) => (await clipFeed({ viewerId })).clips.map((clip) => [clip.id, clip.comments, clip.reposts, clip.reposted, clip.mine]);
    expect(await seenBy(neighbour)).toEqual([[newer.id, 0, 0, false, true], [older.id, 2, 1, true, false]]);
    expect(await seenBy(reporter)).toEqual([[newer.id, 0, 0, false, false], [older.id, 2, 1, false, true]]);
    expect(await seenBy(null)).toEqual([[newer.id, 0, 0, false, false], [older.id, 2, 1, false, false]]);
  }, 90_000);
});

describe("a clip being sent in the background", () => {
  it("is said to be on its way when there is a connection, and waiting when there is none", () => {
    const waiting = { waiting: 1, drafts: 0, needsYou: 0 };
    expect(noticeFor(waiting, true, true)).toBe("1 report is being published.");
    expect(noticeFor({ ...waiting, waiting: 2 }, true, true)).toBe("2 reports are being published.");
    expect(noticeFor(waiting, true, false)).toBe("1 report saved on this device will be published when you are back online.");
    expect(noticeFor(waiting, false, true)).toBe("1 report saved on this device can be published once you sign in.");
  });
});

describe("a double tap on a clip", () => {
  it("only ever likes: liked once, it stays liked however often it is asked again, and the Like button still takes it back", async () => {
    const made = await postClip(reporter, "Liked twice.");
    expect(await toggleLike(neighbour, made.id, true)).toBe(true);
    expect(await toggleLike(neighbour, made.id, true)).toBe(true);
    expect(await db.vote.count({ where: { postId: made.id, kind: "LIKE" } })).toBe(1);
    expect(await toggleLike(neighbour, made.id)).toBe(false);
    expect(await toggleLike(neighbour, made.id, false)).toBe(false);
    expect(await db.vote.count({ where: { postId: made.id, kind: "LIKE" } })).toBe(0);
  }, 60_000);
});

describe("the clips' feeds side by side (22 October 2026)", () => {
  it("For you has every clip; a genre, the clips given it; Local, the watcher's place; Following, whom they follow", async () => {
    const watcher = (await db.user.create({ data: { email: "watcher@example.test", username: "clip_watcher" }, select: { id: true } })).id;
    const sport = await postClip(reporter, "The cup final, from the stand.", { genre: "sports", place: "Ferry Row" });
    const science = await postClip(neighbour, "A comet over the hills.", { genre: "science" });
    const ids = async (section: string | null, viewerId: string | null = watcher) => (await clipFeed({ section, viewerId, take: 24 })).clips.map((clip) => clip.id);

    expect(await ids(null)).toEqual(expect.arrayContaining([sport.id, science.id]));
    expect(await ids("sports")).toEqual([sport.id]);
    expect(await ids("science")).toEqual([science.id]);
    expect(await ids("politics")).toEqual([]);
    // (a genre is what its reporter gave it, shown on the clip)
    expect((await clipFeed({ section: "sports", viewerId: watcher })).clips[0].genre).toBe("sports");

    // Local and Following need something of the watcher's, and say what
    expect((await clipFeed({ section: "local", viewerId: null })).empty).toBe("sign in");
    expect((await clipFeed({ section: "local", viewerId: watcher })).empty).toBe("no place");
    expect((await clipFeed({ section: "following", viewerId: watcher })).empty).toBe("nothing followed");
    await setHomePlace(watcher, "Ferry Row");
    expect(await ids("local")).toEqual([sport.id]);
    await toggleFollow(watcher, { userId: neighbour });
    expect(await ids("following")).toEqual(expect.arrayContaining([science.id]));
    expect(await ids("following")).not.toContain(sport.id);

    // the clip tapped on Home, alone, as the feed shows it; never a post that is not a clip
    expect((await clipById(sport.id, watcher))?.caption).toBe("The cup final, from the stand.");
    const written = await createPost(reporter, { type: "REPORT", headline: "Not a clip", body: "Words only.", links: [], claims: [] });
    expect(await clipById(written.id, watcher)).toBeNull();
  }, 120_000);

  it("refuses a genre that is not one, and Local, which comes from a clip's place", async () => {
    await expect(postClip(reporter, "A made-up genre.", { genre: "gossip" })).rejects.toBeInstanceOf(PostError);
    await expect(postClip(reporter, "Local is not given.", { genre: "local" })).rejects.toBeInstanceOf(PostError);
  }, 60_000);
});
