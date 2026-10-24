// Answering with a clip ("Answer with a clip", on each clip in the feed), against a real (temporary) database. What
// must hold: a clip can quote a post of its own (another clip, or a report), and is then in the feed saying what it
// answers; the person answered is told; an answer to a post since deleted says so; a reply still cannot quote, and a
// reply cannot be answered this way. The people and pictures are fictional.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-answers-storage-"));
delete process.env.C2PA_SIGN_CERT;
delete process.env.C2PA_SIGN_KEY;
const { db } = await import("@/lib/db");
const { clipFeed } = await import("@/lib/clips");
const { saveUpload } = await import("@/lib/media/upload");
const { createPost, PostError } = await import("@/lib/posts/create");
const { deletePost } = await import("@/lib/posts/manage");
const { resetLimits } = await import("@/lib/moderation/limits");

let reporter = "";
let neighbour = "";
let shade = 0;
/** A picture of one colour, a different one each time. */
const picture = async (who: string) => {
  shade += 1;
  const background = { r: (shade * 53) % 256, g: (shade * 97) % 256, b: (shade * 151) % 256 };
  return (await saveUpload(who, await sharp({ create: { width: 40, height: 30, channels: 3, background } }).jpeg().toBuffer())).id;
};
const clip = async (who: string, body: string, more: Record<string, unknown> = {}) =>
  (await createPost(who, { type: "FOOTAGE", body, clip: true, mediaIds: [await picture(who)], links: [], claims: [], ...more })).id;
const answeringOf = async (id: string) => (await clipFeed({})).clips.find((one) => one.id === id)?.answering;

beforeAll(async () => {
  resetLimits();
  reporter = (await db.user.create({ data: { email: "harbour@example.test", username: "harbour_reporter" }, select: { id: true } })).id;
  neighbour = (await db.user.create({ data: { email: "quay@example.test", username: "quay_neighbour" }, select: { id: true } })).id;
});

describe("answering with a clip", () => {
  it("is a clip quoting the post it answers, said so in the feed, and its author is told", async () => {
    const original = await clip(reporter, "The ferry is not running this morning.");
    const answer = await clip(neighbour, "It is running from the other pier.", { quoteOfId: original });
    expect(await answeringOf(answer)).toEqual({ id: original, authorId: reporter, by: "@harbour_reporter", clip: true, gone: null });
    expect(await answeringOf(original)).toBeNull();
    const told = await db.notification.findFirst({ where: { userId: reporter, kind: "QUOTE", postId: answer }, select: { actorId: true } });
    expect(told?.actorId).toBe(neighbour);
  });

  it("can answer a report, and says so when the post it answers is deleted", async () => {
    const report = (await createPost(reporter, { type: "REPORT", headline: "Ferry cancelled", body: "No ferry from the main pier this morning." })).id;
    const answer = await clip(neighbour, "The main pier this morning.", { quoteOfId: report });
    expect(await answeringOf(answer)).toMatchObject({ id: report, clip: false, gone: null });
    await deletePost(reporter, report);
    expect(await answeringOf(answer)).toMatchObject({ id: null, gone: "deleted" });
  });

  it("is never a reply, and never answers one", async () => {
    const original = await clip(reporter, "Queues at the ticket office.");
    const reply = (await createPost(neighbour, { type: "DEBATE", body: "How long is the queue?", parentId: original })).id;
    await expect(createPost(neighbour, { type: "DEBATE", body: "Quoting it under it.", parentId: original, quoteOfId: original })).rejects.toBeInstanceOf(PostError);
    await expect(clip(neighbour, "Answering the question.", { quoteOfId: reply })).rejects.toThrow(/no longer there/);
  });
});
