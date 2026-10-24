// Drafts the editor keeps, and descriptions of pictures and videos. What must hold: a draft the editor keeps as a post is
// written is opened again in the editor and is not called for by the notice (that is for reports waiting to go); a
// description is set only by the person who uploaded the file, only on a picture or a video, only before it is in a
// post, and kept to its length. A real (temporary) database; the people are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { ALT_TEXT_MAX, describeUpload } = await import("@/lib/media/upload");
const { countsFor, editHref, noticeFor, titleOf } = await import("@/lib/outbox/logic");
type Item = Parameters<typeof countsFor>[0][number];

const item = (overrides: Partial<Item>): Item => ({ id: "draft-1", owner: "me", kind: "draft", createdAt: Date.now(), post: null, draft: null, files: [], state: "waiting", problem: null, attempts: 0, nextTryAt: 0, postUrl: null, title: null, sentAt: null, ...overrides });

describe("a draft the editor keeps", () => {
  it("is opened again in the editor, known by its headline, and not called for by the notice", () => {
    const kept = item({ post: { headline: "Flooding on Quay Street", body: "The water is knee deep.", mediaIds: [] }, draft: { headline: "Flooding on Quay Street", body: "The water is knee deep.", place: "", editor: true } });
    const offline = item({ id: "draft-2", draft: { headline: "", body: "Seen at the market.", place: "" } });
    expect(editHref(kept)).toBe("/new?draft=draft-1");
    expect(titleOf(kept)).toBe("Flooding on Quay Street");
    expect(countsFor([kept], "me").drafts).toBe(0);
    expect(noticeFor(countsFor([kept], "me"), true)).toBeNull();
    expect(countsFor([kept, offline], "me").drafts).toBe(1);
  });
});

describe("a description", () => {
  let uploader: string, other: string;
  const file = async (data: Partial<{ uploaderId: string; kind: "IMAGE" | "VIDEO" | "DOCUMENT"; postId: string }>) =>
    (await db.mediaAsset.create({ data: { uploaderId: data.uploaderId ?? uploader, kind: data.kind ?? "IMAGE", status: "READY", storageKey: `media/test/${Math.random().toString(36).slice(2)}`, mimeType: "image/jpeg", bytes: 1, sha256: "0".repeat(64), postId: data.postId ?? null }, select: { id: true } })).id;
  const altOf = async (id: string) => (await db.mediaAsset.findUniqueOrThrow({ where: { id }, select: { altText: true } })).altText;
  beforeAll(async () => {
    [uploader, other] = await Promise.all(["photographer", "passer_by"].map(async (name) => (await db.user.create({ data: { email: `${name}@example.test`, username: name }, select: { id: true } })).id));
  });

  it("is set by the person who uploaded the picture or video, kept to its length, and taken off when emptied", async () => {
    const photo = await file({});
    expect(await describeUpload(uploader, photo, "  A flooded street,\n\nwith a bus   stuck in the water.  ")).toBe(true);
    expect(await altOf(photo)).toBe("A flooded street, with a bus stuck in the water.");
    expect(await describeUpload(uploader, photo, "x".repeat(ALT_TEXT_MAX + 50))).toBe(true);
    expect((await altOf(photo))?.length).toBe(ALT_TEXT_MAX);
    expect(await describeUpload(uploader, photo, "   ")).toBe(true);
    expect(await altOf(photo)).toBeNull();
    const video = await file({ kind: "VIDEO" });
    expect(await describeUpload(uploader, video, "The bridge from the river bank.")).toBe(true);
  });

  it("is not set by anyone else, on a document, or once the file is in a post", async () => {
    const photo = await file({});
    expect(await describeUpload(other, photo, "Not mine to describe.")).toBe(false);
    expect(await describeUpload(uploader, await file({ kind: "DOCUMENT" }), "A PDF.")).toBe(false);
    const post = await db.post.create({ data: { authorId: uploader, type: "FOOTAGE", body: "Posted already." }, select: { id: true } });
    expect(await describeUpload(uploader, await file({ postId: post.id }), "Too late here.")).toBe(false);
    expect(await altOf(photo)).toBeNull();
  });
});
