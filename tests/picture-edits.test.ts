// A picture edited before it is posted (words, a drawing, a filter: lib/media/picture-edits.ts). The rules that must hold:
// an upload may say only the known kinds of edit; only a picture is taken as edited (a video never is); what was done
// is kept with the file, and the post and the clips say it was edited; a filter does to the pixels what the editor
// showed. Against a real (temporary) database; nothing leaves this computer.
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
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-edits-storage-"));
delete process.env.C2PA_SIGN_CERT;
delete process.env.C2PA_SIGN_KEY;
const { db } = await import("@/lib/db");
const { clipFeed } = await import("@/lib/clips");
const { saveUpload } = await import("@/lib/media/upload");
const { createPost } = await import("@/lib/posts/create");
const { applyFilter, editsSentence, filterMatrix, readEdits } = await import("@/lib/media/picture-edits");

let work: string;
let reporter: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-edits-test-"));
  reporter = (await db.user.create({ data: { email: "editor@example.test", username: "edits_pictures" }, select: { id: true } })).id;
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

const photo = () => sharp({ create: { width: 48, height: 32, channels: 3, background: { r: 200, g: 60, b: 40 } } }).jpeg().toBuffer();

describe("what an upload may say was done", () => {
  it("is the known kinds, each once, in their order; anything else is nothing", () => {
    expect(readEdits("filter,text")).toEqual(["text", "filter"]);
    expect(readEdits("text, text ,drawing")).toEqual(["text", "drawing"]);
    expect(readEdits("stickers,<script>")).toBeNull();
    expect(readEdits("")).toBeNull();
    expect(readEdits(null)).toBeNull();
    expect(readEdits(["text"])).toBeNull();
  });

  it("is said on the post in plain words", () => {
    expect(editsSentence(["text"])).toBe("Words were added");
    expect(editsSentence(["drawing"])).toBe("A drawing was added");
    expect(editsSentence(["filter"])).toBe("A filter was added");
    expect(editsSentence(["filter", "text"])).toBe("Words and a filter were added");
    expect(editsSentence(["text", "drawing", "filter"])).toBe("Words, a drawing and a filter were added");
  });
});

describe("a filter", () => {
  it("changes the pixels as the editor shows it: none is none, mono is grey, vivid is brighter in colour, fade lifts black", () => {
    expect(filterMatrix("none")).toEqual([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]);
    const pixel = (r: number, g: number, b: number) => new Uint8ClampedArray([r, g, b, 255]);
    const spread = (p: Uint8ClampedArray) => Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]);

    const same = pixel(200, 60, 40);
    applyFilter(same, "none");
    expect([...same]).toEqual([200, 60, 40, 255]);

    const grey = pixel(200, 60, 40);
    applyFilter(grey, "mono");
    expect(grey[0]).toBe(grey[1]);
    expect(grey[1]).toBe(grey[2]);

    const vivid = pixel(160, 100, 80);
    applyFilter(vivid, "vivid");
    expect(spread(vivid)).toBeGreaterThan(spread(pixel(160, 100, 80)));

    const black = pixel(0, 0, 0);
    applyFilter(black, "fade");
    expect(black[0]).toBeGreaterThan(0);
    expect(black[3]).toBe(255);   // (never the transparency)
  });
});

describe("an edited picture", () => {
  it("is kept saying what was done, and its post and the clips say it was edited", async () => {
    const edited = await saveUpload(reporter, await photo(), { edits: ["text", "filter"] });
    const plain = await saveUpload(reporter, await photo());
    const rows = await db.mediaAsset.findMany({ where: { id: { in: [edited.id, plain.id] } }, select: { id: true, edits: true } });
    expect(Object.fromEntries(rows.map((row) => [row.id, row.edits]))).toEqual({ [edited.id]: "text,filter", [plain.id]: null });

    const made = await createPost(reporter, { type: "FOOTAGE", body: "The bridge, with the closed lane marked.", clip: true, mediaIds: [edited.id], links: [], claims: [] });
    const page = await clipFeed({ viewerId: null });
    expect(page.clips.find((clip) => clip.id === made.id)?.media.edited).toBe(true);
  });

  it("is never a video: a video sent saying it was edited is kept as it is", async () => {
    const file = path.join(work, "clip.mp4");
    const recorded = spawnSync(ffmpegPath as string, ["-hide_banner", "-y", "-f", "lavfi", "-i", "testsrc=s=72x128:d=1:r=5", "-c:v", "libx264", "-pix_fmt", "yuv420p", file]);
    expect(recorded.status, recorded.stderr?.toString().slice(-300)).toBe(0);
    const video = await saveUpload(reporter, await readFile(file), { edits: ["drawing"] });
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: video.id } })).edits).toBeNull();
  }, 60_000);
});
