// Voice messages and videos in messages (the owner's list, 15 October 2026: "Voice notes, video"), against a real
// (temporary) database and ffmpeg. The rules that must hold: a recording with sound and no picture is kept as sound,
// rewritten with nothing else of it (no title, no metadata), whether WebM, MP4 or Ogg; a message carries a photo, a video
// or a voice message of two minutes at most, never a document; a post carries a sound recording only as a report of
// its own (one, never in a reply or a clip: components/camera/sound-report.tsx); in a request the
// recording is held back like a photo. Recordings are made by the test (a tone), nothing is a real voice.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-voice-storage-"));
delete process.env.C2PA_SIGN_CERT;
delete process.env.C2PA_SIGN_KEY;
const { db } = await import("@/lib/db");
const { processUpload, describeVideo } = await import("@/lib/media/process");
const { saveUpload } = await import("@/lib/media/upload");
const { sendMessage, thread, MessageError } = await import("@/lib/messages");
const { createPost, PostError } = await import("@/lib/posts/create");
const { toggleFollow } = await import("@/lib/posts/votes");

let work: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-voice-test-"));
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

/** A recording of a tone, as a phone's recorder might make one, with a title in its metadata. */
async function recording(seconds: number, extension: "webm" | "m4a" | "ogg"): Promise<Buffer> {
  const file = path.join(work, `tone-${seconds}-${Math.random().toString(36).slice(2)}.${extension}`);
  const codec = extension === "m4a" ? ["-c:a", "aac"] : ["-c:a", "libopus"];
  const made = spawnSync(ffmpegPath as string, ["-hide_banner", "-y", "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`, ...codec, "-metadata", "title=Ana's secret memo", file]);
  expect(made.status, made.stderr?.toString().slice(-300)).toBe(0);
  return readFile(file);
}
async function video(seconds: number): Promise<Buffer> {
  const file = path.join(work, `video-${seconds}.mp4`);
  const made = spawnSync(ffmpegPath as string, ["-hide_banner", "-y", "-f", "lavfi", "-i", `testsrc=s=72x128:d=${seconds}:r=5`, "-c:v", "libx264", "-pix_fmt", "yuv420p", file]);
  expect(made.status, made.stderr?.toString().slice(-300)).toBe(0);
  return readFile(file);
}
let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;

describe("a recording", () => {
  it("with sound and no picture is kept as sound, with nothing else of it, whether WebM, MP4 or Ogg", async () => {
    for (const [extension, mimeType] of [["webm", "audio/webm"], ["m4a", "audio/mp4"], ["ogg", "audio/ogg"]] as const) {
      const processed = await processUpload(await recording(2, extension));
      expect([processed.kind, processed.mimeType], extension).toEqual(["AUDIO", mimeType]);
      expect(processed.durationSeconds, extension).toBeGreaterThan(1.5);
      const out = path.join(work, `out.${processed.extension}`);
      await (await import("node:fs/promises")).writeFile(out, processed.data);
      expect(await describeVideo(out), extension).not.toMatch(/secret memo/);
    }
  }, 60_000);
});

describe("a message", () => {
  it("carries a voice message or a video of two minutes at most, held back in a request like a photo", async () => {
    const [ana, ben] = await Promise.all([person("ana"), person("ben")]);
    await toggleFollow(ben, { userId: ana });   // (ana's message is not a request to ben)
    const voice = await saveUpload(ana, await recording(2, "webm"));
    expect(voice.kind).toBe("AUDIO");
    const sent = await sendMessage(ana, { toUserId: ben, body: "", mediaId: voice.id });
    const shown = (await thread(ben, sent.conversationId))!.messages.find((message) => message.id === sent.messageId)!;
    expect(shown.voice).toEqual({ id: voice.id });
    expect(shown.photo).toBeNull();

    const clip = await saveUpload(ana, await video(2));
    const withVideo = await sendMessage(ana, { conversationId: sent.conversationId, body: "The road this morning.", mediaId: clip.id });
    expect((await thread(ben, sent.conversationId))!.messages.find((message) => message.id === withVideo.messageId)!.video).toEqual({ id: clip.id });

    const long = await saveUpload(ana, await recording(125, "webm"));
    await expect(sendMessage(ana, { conversationId: sent.conversationId, body: "", mediaId: long.id })).rejects.toBeInstanceOf(MessageError);

    // a request: what came with it is held back, and said
    const cara = await person("cara");
    const voiceForCara = await saveUpload(ana, await recording(1, "ogg"));
    const request = await sendMessage(ana, { toUserId: cara, body: "Hello.", mediaId: voiceForCara.id });
    const held = (await thread(cara, request.conversationId))!.messages[0];
    expect([held.voice, held.held]).toEqual([null, "a voice message"]);
  }, 90_000);

  it("is posted only as a report of its own: one to a post, never in a reply or a clip", async () => {
    const dan = await person("dan");
    const [one, two, three, four] = await Promise.all([1, 2, 3, 4].map(async () => saveUpload(dan, await recording(1, "webm"))));
    await expect(createPost(dan, { type: "FOOTAGE", body: "Two recordings.", mediaIds: [one.id, two.id], links: [], claims: [] })).rejects.toBeInstanceOf(PostError);
    await expect(createPost(dan, { type: "FOOTAGE", body: "A clip of sound.", clip: true, mediaIds: [one.id], links: [], claims: [] })).rejects.toBeInstanceOf(PostError);
    const report = await createPost(dan, { type: "FOOTAGE", body: "Sirens on the ring road, recorded from the bridge.", mediaIds: [three.id], links: [], claims: [] });
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: three.id } })).postId).toBe(report.id);
    await expect(createPost(dan, { type: "DEBATE", body: "And another.", parentId: report.id, mediaIds: [four.id], links: [], claims: [] })).rejects.toBeInstanceOf(PostError);
  }, 90_000);
});
