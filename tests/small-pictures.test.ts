// The small picture of an uploaded picture or video (lib/media/small.ts), which the map's bubbles show. The rules that
// must hold: it is a small JPEG of the picture, or of one of a video's first moments, never bigger than the file's
// own picture and carrying nothing but the picture; something that is not a picture gives none; and it is made once,
// however many readers ask at the same moment, and not kept when it could not be made. With real files made here.
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { makeSmall, SMALL_SIDE, SmallPictures } from "@/lib/media/small";

let work: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-small-test-"));
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 30, g: 110, b: 70 } } }).png().toBuffer();

describe("a small picture", () => {
  it("of a picture is a JPEG that fits the square, in the picture's own shape", async () => {
    const small = (await makeSmall("IMAGE", await photo(800, 600)))!;
    const made = await sharp(small).metadata();
    expect([made.format, made.width, made.height]).toEqual(["jpeg", SMALL_SIDE, 180]);
    expect(made.exif).toBeUndefined();
    expect(small.length).toBeLessThan(20_000);
  });

  it("is never made bigger than the picture it is of", async () => {
    const made = await sharp((await makeSmall("IMAGE", await photo(64, 40)))!).metadata();
    expect([made.width, made.height]).toEqual([64, 40]);
  });

  it("of a video is one of its first moments", async () => {
    const source = path.join(work, "clip.mp4");
    const clip = spawnSync(ffmpegPath as string, ["-hide_banner", "-y", "-f", "lavfi", "-i", "testsrc=duration=1:size=640x360:rate=10", "-c:v", "mpeg4", source]);
    expect(clip.status, clip.stderr?.toString().slice(-400)).toBe(0);
    const small = (await makeSmall("VIDEO", await readFile(source)))!;
    const made = await sharp(small).metadata();
    expect([made.format, made.width, made.height]).toEqual(["jpeg", SMALL_SIDE, 135]);
    // (the test pattern is bright bars, not a black frame)
    const { channels } = await sharp(small).stats();
    expect(Math.max(...channels.map((channel) => channel.mean))).toBeGreaterThan(60);
  }, 60_000);

  it("is not made of something that is not a picture or a video", async () => {
    expect(await makeSmall("IMAGE", Buffer.from("not a picture at all"))).toBeNull();
    expect(await makeSmall("VIDEO", Buffer.from("not a video at all"))).toBeNull();
    expect(await makeSmall("VIDEO", await photo(64, 40))).toBeNull();   // (a picture is not a video)
  });
});

describe("keeping small pictures", () => {
  it("makes each one once, however many ask and whenever, and reads the file only then", async () => {
    let made = 0;
    let read = 0;
    const pictures = new SmallPictures(async () => {
      made += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return Buffer.from("small");
    });
    const file = async () => {
      read += 1;
      return Buffer.from("stored");
    };
    const together = await Promise.all([pictures.get("one", "IMAGE", file), pictures.get("one", "IMAGE", file), pictures.get("one", "IMAGE", file)]);
    expect(together.map((small) => small?.toString())).toEqual(["small", "small", "small"]);
    expect((await pictures.get("one", "IMAGE", file))?.toString()).toBe("small");
    expect([made, read]).toEqual([1, 1]);
    await pictures.get("two", "VIDEO", file);
    expect([made, read]).toEqual([2, 2]);
  });

  it("keeps nothing for a file that is gone or could not be drawn, and asks again next time", async () => {
    let made = 0;
    const pictures = new SmallPictures(async () => {
      made += 1;
      return made === 1 ? null : Buffer.from("small");
    });
    expect(await pictures.get("gone", "IMAGE", async () => null)).toBeNull();
    expect(made).toBe(0);   // (no file: nothing to draw from)
    expect(await pictures.get("odd", "IMAGE", async () => Buffer.from("stored"))).toBeNull();
    expect((await pictures.get("odd", "IMAGE", async () => Buffer.from("stored")))?.toString()).toBe("small");
  });

  it("does only a couple at a time, and still answers everyone", async () => {
    let running = 0;
    let most = 0;
    const pictures = new SmallPictures(async () => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 15));
      running -= 1;
      return Buffer.from("small");
    });
    const all = await Promise.all(Array.from({ length: 7 }, (_, index) => pictures.get(`file-${index}`, "IMAGE", async () => Buffer.from("stored"))));
    expect(all.every((small) => small?.toString() === "small")).toBe(true);
    expect(most).toBe(2);
  });
});
