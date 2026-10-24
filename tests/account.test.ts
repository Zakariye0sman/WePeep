// Deleting an account, and the hourly tidy-up: what the Privacy Policy says is removed, is removed. Against a real
// (temporary) database and a temporary storage folder. People, places and outlets are fictional.
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const storageDir = mkdtempSync(path.join(tmpdir(), "prosophic-account-storage-"));
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = storageDir;
const { db } = await import("@/lib/db");
const { deleteAccount } = await import("@/lib/accounts/deletion");
const { createPost } = await import("@/lib/posts/create");
const { attachEvidence } = await import("@/lib/claims/attach");
const { saveUpload } = await import("@/lib/media/upload");
const { toggleFollow, toggleLike } = await import("@/lib/posts/votes");
const { raiseFlag } = await import("@/lib/moderation");
const { housekeeping, UNPOSTED_UPLOAD_HOURS } = await import("@/lib/site/housekeeping");

const person = async (name: string) => (await db.user.create({ data: { email: `${name}@example.test`, username: name }, select: { id: true } })).id;
const photo = () => sharp({ create: { width: 40, height: 30, channels: 3, background: "#888888" } }).jpeg().toBuffer();
const SENTENCE = "The Mill Lane crossing was closed on Tuesday.";
const storedFiles = () => (existsSync(storageDir) ? (readdirSync(storageDir, { recursive: true }) as string[]).filter((name) => /\.(jpg|png|mp4|pdf)$/.test(name)) : []);

async function report(author: string, links: string[], extra: Record<string, unknown> = {}) {
  const { id } = await createPost(author, { type: "REPORT", headline: "Crossing closed", body: SENTENCE, place: "Mill Lane", claims: [{ start: 0, end: SENTENCE.length, evidence: links.map((url) => ({ type: "NEWS_ARTICLE", url })) }], ...extra });
  return { postId: id, claimId: (await db.claim.findFirstOrThrow({ where: { postId: id } })).id };
}

describe("deleting an account", () => {
  it("removes the person and everything they made, and leaves other people's work standing", async () => {
    const [leaving, staying, other] = await Promise.all([person("leaving_soon"), person("staying_put"), person("another_one")]);

    // what the leaving person made: a report with a photo, a reply, evidence on someone else's claim, a like, a follow, a flag
    const picture = await saveUpload(leaving, await photo());
    const footage = await createPost(leaving, { type: "FOOTAGE", headline: "The barrier", body: "The barrier across Mill Lane.", mediaIds: [picture.id] });
    const theirs = await report(leaving, ["https://lane-gazette.example/a"]);
    const kept = await report(staying, ["https://lane-gazette.example/b"]);
    await attachEvidence(leaving, { claimId: kept.claimId, side: "supporting", evidence: { type: "OFFICIAL_RECORD", url: "https://parish.example/notice" } });
    await attachEvidence(other, { claimId: kept.claimId, side: "supporting", evidence: { type: "FOOTAGE", linkedPostId: footage.id } });   // cites the leaving person's footage
    await createPost(leaving, { type: "DEBATE", body: "I saw it too.", parentId: kept.postId });
    const answer = await createPost(staying, { type: "DEBATE", body: "Thanks for the report.", parentId: theirs.postId });   // someone else's reply under their post
    await toggleLike(leaving, kept.postId);
    await toggleFollow(leaving, { userId: staying });
    await toggleFollow(staying, { userId: leaving });
    await raiseFlag(leaving, { kind: "SPAM", postId: kept.postId, reason: "Testing that a flag goes with its author." });
    await db.session.create({ data: { sessionToken: "token-of-the-leaving", userId: leaving, expires: new Date(Date.now() + 86_400_000) } });
    expect((await db.claim.findUniqueOrThrow({ where: { id: kept.claimId } })).independentSourceCount).toBe(3);
    expect(storedFiles()).toHaveLength(1);

    expect(await deleteAccount(leaving)).toBe(true);

    expect(await db.user.findUnique({ where: { id: leaving } })).toBeNull();
    expect(await db.post.count({ where: { authorId: leaving } })).toBe(0);
    expect(await db.post.findUnique({ where: { id: answer.id } })).toBeNull();          // the discussion under their post went with it
    expect(await db.claim.findUnique({ where: { id: theirs.claimId } })).toBeNull();
    expect(await db.evidence.count({ where: { submittedById: leaving } })).toBe(0);
    expect(await db.mediaAsset.count({ where: { uploaderId: leaving } })).toBe(0);
    expect(storedFiles()).toHaveLength(0);                                              // the file itself, not only its row
    expect(await db.vote.count({ where: { userId: leaving } })).toBe(0);
    expect(await db.follow.count({ where: { OR: [{ followerId: leaving }, { userId: leaving }] } })).toBe(0);
    expect(await db.flag.count({ where: { raisedById: leaving } })).toBe(0);
    expect(await db.session.count({ where: { userId: leaving } })).toBe(0);              // signed out everywhere
    expect(await db.source.count({ where: { userId: leaving } })).toBe(0);

    // the other person's post is still there, rated on what is left: their own link only
    const after = await db.claim.findUniqueOrThrow({ where: { id: kept.claimId }, include: { evidence: true } });
    expect(after.evidence.map((item) => item.url)).toEqual(["https://lane-gazette.example/b"]);   // no evidence left pointing at nothing
    expect([after.status, after.independentSourceCount]).toEqual(["SUPPORTED", 1]);
    expect(await db.post.findUnique({ where: { id: kept.postId } })).not.toBeNull();
    expect(await db.user.count({ where: { id: { in: [staying, other] } } })).toBe(2);

    // the username is free again, and deleting twice is not an error
    expect(await deleteAccount(leaving)).toBe(false);
    await expect(person("leaving_soon")).resolves.toBeTruthy();
  });
});

describe("the hourly tidy-up", () => {
  it("deletes expired sessions and sign-in links, and files uploaded but never posted", async () => {
    const uploader = await person("uploads_things");
    const now = new Date();
    const long = new Date(now.getTime() - (UNPOSTED_UPLOAD_HOURS + 1) * 3_600_000);

    await db.session.createMany({ data: [
      { sessionToken: "expired", userId: uploader, expires: new Date(now.getTime() - 1000) },
      { sessionToken: "current", userId: uploader, expires: new Date(now.getTime() + 86_400_000) },
    ] });
    await db.verificationToken.createMany({ data: [
      { identifier: "a@example.test", token: "old", expires: new Date(now.getTime() - 1000) },
      { identifier: "b@example.test", token: "new", expires: new Date(now.getTime() + 600_000) },
    ] });
    const forgotten = await saveUpload(uploader, await photo());
    const recent = await saveUpload(uploader, await photo());
    const posted = await saveUpload(uploader, await photo());
    // (a profile's picture and its cover are kept however old they are)
    const avatar = await saveUpload(uploader, await photo());
    const cover = await saveUpload(uploader, await photo());
    await db.user.update({ where: { id: uploader }, data: { avatarId: avatar.id, coverId: cover.id } });
    await createPost(uploader, { type: "FOOTAGE", headline: "Posted", body: "A posted photo.", mediaIds: [posted.id] });
    await db.mediaAsset.updateMany({ where: { id: { in: [forgotten.id, posted.id, avatar.id, cover.id] } }, data: { createdAt: long } });
    const before = storedFiles().length;

    expect(await housekeeping(now)).toMatchObject({ sessions: 1, links: 1, uploads: 1 });
    expect((await db.session.findMany({ select: { sessionToken: true } })).map((row) => row.sessionToken)).toEqual(["current"]);
    expect((await db.verificationToken.findMany({ select: { token: true } })).map((row) => row.token)).toEqual(["new"]);
    expect((await db.mediaAsset.findMany({ where: { uploaderId: uploader }, select: { id: true } })).map((row) => row.id).sort()).toEqual([recent.id, posted.id, avatar.id, cover.id].sort());
    expect(storedFiles().length).toBe(before - 1);
    expect(await housekeeping(now)).toMatchObject({ sessions: 0, links: 0, uploads: 0 });   // nothing left to do
  });
});
