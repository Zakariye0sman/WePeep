// Pictures and videos that show injury, violence or death (the owner's list, 15 October 2026: "blurring sensitive
// content"), against a real (temporary) database. The rules that must hold: a post says so as it is posted or later, by
// its author or a moderator and nobody else; the clips know it; each person may choose not to have such footage
// covered, and it is covered unless they do. The people are fictional.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-sensitive-storage-"));
delete process.env.C2PA_SIGN_CERT;
delete process.env.C2PA_SIGN_KEY;
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { setSensitive } = await import("@/lib/posts/manage");
const { saveUpload } = await import("@/lib/media/upload");
const { clipFeed } = await import("@/lib/clips");
const { setPrivacy } = await import("@/lib/accounts/profile");

let made = 0;
const person = async (name: string, role: "USER" | "MODERATOR" = "USER") => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, role }, select: { id: true } })).id;
const photo = () => sharp({ create: { width: 48, height: 32, channels: 3, background: "#844" } }).jpeg().toBuffer();

let reporter: string, moderator: string, stranger: string;
beforeAll(async () => {
  [reporter, moderator, stranger] = await Promise.all([person("reporter"), person("desk", "MODERATOR"), person("stranger")]);
});

describe("an upsetting post", () => {
  it("says so as it is posted, and the clips know it", async () => {
    const picture = await saveUpload(reporter, await photo());
    const made = await createPost(reporter, { type: "FOOTAGE", body: "After the crash on the ring road.", clip: true, mediaIds: [picture.id], links: [], claims: [], sensitive: true });
    expect((await db.post.findUniqueOrThrow({ where: { id: made.id } })).sensitive).toBe(true);
    expect((await clipFeed({ viewerId: null })).clips.find((clip) => clip.id === made.id)?.sensitive).toBe(true);
    const plain = await createPost(reporter, { type: "LOCAL_ISSUE", headline: "Pothole", body: "A pothole on Mill Road.", place: "Mill Road" });
    expect((await db.post.findUniqueOrThrow({ where: { id: plain.id } })).sensitive).toBe(false);
    await expect(createPost(reporter, { type: "LOCAL_ISSUE", headline: "x", body: "y", place: "Mill Road", sensitive: "yes" })).rejects.toBeInstanceOf(PostError);
  });

  it("is said so later by its author or a moderator, never by anyone else", async () => {
    const made = await createPost(reporter, { type: "LOCAL_ISSUE", headline: "Fire on Quarry Lane", body: "A fire on Quarry Lane.", place: "Quarry Lane" });
    expect(await setSensitive(reporter, made.id, true)).toBe(true);
    expect(await setSensitive(moderator, made.id, false)).toBe(false);
    await expect(setSensitive(stranger, made.id, true)).rejects.toBeInstanceOf(PostError);
    expect((await db.post.findUniqueOrThrow({ where: { id: made.id } })).sensitive).toBe(false);
    await db.post.update({ where: { id: made.id }, data: { removedAt: new Date() } });
    await expect(setSensitive(reporter, made.id, true)).rejects.toBeInstanceOf(PostError);
  });
});

describe("covering", () => {
  it("is on for everyone until they switch it off", async () => {
    expect((await db.user.findUniqueOrThrow({ where: { id: stranger } })).coverSensitive).toBe(true);
    await setPrivacy(stranger, { showPlace: true, searchable: true, repliesFrom: "EVERYONE", mentionsFrom: "EVERYONE", readReceipts: true, showActive: true, showFollows: true, coverSensitive: false });
    expect((await db.user.findUniqueOrThrow({ where: { id: stranger } })).coverSensitive).toBe(false);
  });
});
