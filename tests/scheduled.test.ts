// Scheduled posts, against a real (temporary) database. What must hold: until its time a scheduled post is not a post
// and tells nobody anything (no mention, no notification); its files are kept for it, not swept away; at its time it is
// published as if Publish were pressed then, once, and its author is told; if it cannot be, its author is told why and
// it waits; it can be published now, moved, or cancelled (and then its files are no longer kept). The people and places
// are fictional.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-scheduled-storage-"));
const { db } = await import("@/lib/db");
const { housekeeping } = await import("@/lib/site/housekeeping");
const { exportData } = await import("@/lib/accounts/export");
const { REPLY_TYPE } = await import("@/lib/posts/input");
const { SCHEDULED_JOB, SCHEDULED_MAX, ScheduleError, cancelScheduled, publishScheduled, reschedule, scheduledOf, schedulePost } = await import("@/lib/posts/scheduled");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true, username: true } }));
const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const key = () => `client-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const report = (words: string, extra: Record<string, unknown> = {}) => ({ type: "REPORT", headline: `Bridge works ${(made += 1)}`, body: `${words} (${made})`, place: "Mill Road", mediaIds: [], links: [], claims: [], ...extra });
const file = async (uploaderId: string, hoursOld = 0) =>
  (await db.mediaAsset.create({ data: { uploaderId, kind: "IMAGE", status: "READY", storageKey: `media/test/${Math.random().toString(36).slice(2)}.jpg`, mimeType: "image/jpeg", bytes: 10, sha256: "0".repeat(64), width: 10, height: 10, createdAt: new Date(Date.now() - hoursOld * 3_600_000) }, select: { id: true } })).id;

let author: { id: string; username: string | null };
let named: { id: string; username: string | null };
beforeAll(async () => {
  [author, named] = await Promise.all([person("writer"), person("named")]);
});

describe("a scheduled post", () => {
  it("is not a post until its time, tells nobody anything, and keeps its files", async () => {
    const photo = await file(author.id, 30);   // (older than the day a file never posted is kept)
    const posts = await db.post.count({ where: { authorId: author.id } });
    const row = await schedulePost(author.id, report(`The bridge closes on Monday, @${named.username} said.`, { mediaIds: [photo] }), inMinutes(90), key());
    expect(await db.post.count({ where: { authorId: author.id } })).toBe(posts);
    expect(await db.notification.count({ where: { userId: named.id } })).toBe(0);
    const job = await db.job.findFirstOrThrow({ where: { type: SCHEDULED_JOB, dedupeKey: `${row.id}:${row.publishAt.getTime()}` } });
    expect(Math.abs(job.runAt.getTime() - row.publishAt.getTime())).toBeLessThan(1000);
    await housekeeping();
    expect(await db.mediaAsset.count({ where: { id: photo } })).toBe(1);   // kept for it
    expect((await scheduledOf(author.id)).find((one) => one.id === row.id)).toMatchObject({ files: 1, problem: null });
  });

  it("is published at its time as if Publish were pressed then, once, and its author is told", async () => {
    const photo = await file(author.id);
    const clientId = key();
    const row = await schedulePost(author.id, report(`The road reopens at noon, says @${named.username}.`, { mediaIds: [photo] }), inMinutes(10), clientId);
    expect(await publishScheduled(row.id)).toBeNull();   // (not yet its time)
    const published = await publishScheduled(row.id, { now: new Date(Date.now() + 11 * 60_000) });
    expect(published?.url).toBe(`/post/${published?.postId}`);
    const post = await db.post.findUniqueOrThrow({ where: { id: published!.postId }, select: { authorId: true, clientId: true, media: { select: { id: true } } } });
    expect(post).toMatchObject({ authorId: author.id, clientId, media: [{ id: photo }] });
    expect(await db.scheduledPost.count({ where: { id: row.id } })).toBe(0);
    expect(await db.scheduledMedia.count({ where: { mediaId: photo } })).toBe(0);
    expect(await db.notification.count({ where: { userId: named.id, kind: "MENTION", postId: post ? published!.postId : "" } })).toBe(1);   // (told now, not before)
    expect(await db.notification.count({ where: { userId: author.id, kind: "SCHEDULED_PUBLISHED", postId: published!.postId } })).toBe(1);
    expect(await publishScheduled(row.id, { now: new Date(Date.now() + 11 * 60_000) })).toBeNull();   // (once)
  });

  it("that cannot be published says why, waits, and can be moved, published now or cancelled", async () => {
    const photo = await file(author.id);
    const row = await schedulePost(author.id, report("The market moves to the square.", { mediaIds: [photo] }), inMinutes(10), key());
    await db.mediaAsset.update({ where: { id: photo }, data: { status: "FAILED" } });   // (its file gone meanwhile)
    expect(await publishScheduled(row.id, { now: new Date(Date.now() + 11 * 60_000) })).toBeNull();
    const failed = await db.notification.findFirstOrThrow({ where: { userId: author.id, kind: "SCHEDULED_FAILED" } });
    expect(failed.detail).toMatch(/not available/);
    expect((await scheduledOf(author.id)).find((one) => one.id === row.id)?.problem).toMatch(/not available/);
    expect(await publishScheduled(row.id, { now: new Date(Date.now() + 60 * 60_000) })).toBeNull();   // (waits for its author)
    await expect(publishScheduled(row.id, { byAuthor: author.id })).rejects.toBeInstanceOf(ScheduleError);
    const later = await reschedule(author.id, row.id, inMinutes(120));
    expect((await db.scheduledPost.findUniqueOrThrow({ where: { id: row.id } })).problem).toBeNull();
    expect(await db.job.count({ where: { type: SCHEDULED_JOB, dedupeKey: `${row.id}:${later.getTime()}` } })).toBe(1);
    await expect(reschedule(named.id, row.id, inMinutes(130))).rejects.toThrow("no longer waiting");   // (only its author)
    expect(await cancelScheduled(named.id, row.id)).toBe(false);
    expect(await cancelScheduled(author.id, row.id)).toBe(true);
    expect(await db.scheduledMedia.count({ where: { mediaId: photo } })).toBe(0);   // (its files are no longer kept)
  });

  it("is refused for a time too soon or too far, a reply or a clip, and an event before it", async () => {
    for (const [when, words] of [[inMinutes(1), /at least 5 minutes/], [inMinutes(60 * 24 * 31), /within 30 days/], ["soon", /Say when/]] as const) {
      await expect(schedulePost(author.id, report("Too soon or too far."), when, key()), String(when)).rejects.toThrow(words);
    }
    const parent = await db.post.findFirstOrThrow({ where: { authorId: author.id }, select: { id: true } });
    await expect(schedulePost(author.id, { type: REPLY_TYPE, body: "A reply.", parentId: parent.id }, inMinutes(30), key())).rejects.toThrow(/Only a post of your own/);
    await expect(schedulePost(author.id, { type: "FOOTAGE", body: "A clip.", clip: true, mediaIds: [await file(author.id)] }, inMinutes(30), key())).rejects.toThrow(/Only a post of your own/);
    await expect(schedulePost(author.id, report("A meeting.", { event: { startsAt: inMinutes(60), place: "The hall" } }), inMinutes(90), key())).rejects.toThrow(/event would have started/);
    await expect(schedulePost(author.id, report("Someone else's file.", { mediaIds: [await file(named.id)] }), inMinutes(30), key())).rejects.toThrow(/not available/);
  });

  it("is kept once for its device's identifier, at most twenty waiting, and is in Download your data", async () => {
    const clientId = key();
    const first = await schedulePost(named.id, report("Once."), inMinutes(30), clientId);
    expect((await schedulePost(named.id, report("Once."), inMinutes(40), clientId)).id).toBe(first.id);
    for (let count = (await db.scheduledPost.count({ where: { authorId: named.id } })); count < SCHEDULED_MAX; count += 1) await schedulePost(named.id, report(`Waiting ${count}.`), inMinutes(30 + count), key());
    await expect(schedulePost(named.id, report("One too many."), inMinutes(30), key())).rejects.toThrow(/20 posts waiting/);
    const data = (await exportData(named.id, "https://prosophic.example")) as unknown as { scheduledPosts: { toBePublished: string }[] };
    expect(data.scheduledPosts).toHaveLength(SCHEDULED_MAX);
  });
});
