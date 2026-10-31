// Reporter safety: nothing uploaded keeps its metadata. Checked with real files made here: a photo carrying GPS and a
// device name, a video carrying a location, a PDF carrying an author -- each must come out without them.
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";
import { PDFDocument, PDFName } from "pdf-lib";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MAX_BYTES, MediaError, describeVideo, processUpload, sniff } from "@/lib/media/process";
import { LocalStorage } from "@/lib/storage/local";

let work: string;
beforeAll(async () => {
  work = await mkdtemp(path.join(tmpdir(), "prosophic-media-test-"));
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

/** A photo as a phone would write it: with where it was taken, when, and on what. */
async function photoWithMetadata(format: "jpeg" | "webp" | "png", orientation?: number): Promise<Buffer> {
  const image = sharp({ create: { width: 64, height: 40, channels: 3, background: { r: 200, g: 60, b: 40 } } }).withExif({
    IFD0: { Make: "ExampleCam", Model: "Field 7", Software: "ExampleOS 3", Artist: "A Named Person", ...(orientation ? { Orientation: String(orientation) } : {}) },
    IFD2: { DateTimeOriginal: "2031:05:04 10:11:12" },
    IFD3: { GPSLatitudeRef: "N", GPSLatitude: "51/1 30/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "0/1 7/1 30/1" },
  });
  return format === "jpeg" ? image.jpeg().toBuffer() : format === "webp" ? image.webp().toBuffer() : image.png().toBuffer();
}

describe("photos", () => {
  it("come out with no EXIF, GPS or device data, whatever the format", async () => {
    for (const format of ["jpeg", "webp", "png"] as const) {
      const original = await photoWithMetadata(format);
      const before = await sharp(original).metadata();
      expect(before.exif, `${format}: the test photo really carries metadata`).toBeDefined();
      expect(original.includes(Buffer.from("ExampleCam"))).toBe(true);

      const processed = await processUpload(original);
      const after = await sharp(processed.data).metadata();
      expect(after.exif, format).toBeUndefined();
      expect(after.xmp, format).toBeUndefined();
      expect(after.icc, format).toBeUndefined();
      for (const leaked of ["ExampleCam", "Field 7", "A Named Person", "2031:05:04", "GPS"]) {
        expect(processed.data.includes(Buffer.from(leaked)), `${format} still contains ${leaked}`).toBe(false);
      }
      expect([processed.kind, processed.metadataStripped]).toEqual(["IMAGE", true]);
      expect([processed.width, processed.height]).toEqual([64, 40]);
    }
  });

  it("stay the right way up once the orientation tag is gone", async () => {
    // orientation 6: the camera was held on its side, so the stored 64x40 picture is meant to be shown as 40x64
    const sideways = await sharp({ create: { width: 64, height: 40, channels: 3, background: { r: 200, g: 60, b: 40 } } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const before = await sharp(sideways).metadata();
    expect([before.width, before.height, before.orientation], "the test photo really is stored sideways").toEqual([64, 40, 6]);
    const processed = await processUpload(sideways);
    expect([processed.width, processed.height]).toEqual([40, 64]);
    expect((await sharp(processed.data).metadata()).orientation).toBeUndefined();
  });

  it("keep every frame of an animation", async () => {
    const frames = await sharp({ create: { width: 16, height: 16 * 3, channels: 4, background: { r: 0, g: 120, b: 80, alpha: 1 } } })
      .gif({ loop: 0, delay: [100, 100, 100] })
      .toBuffer();
    const animated = await sharp(frames, { animated: true, pages: -1 }).metadata();
    const processed = await processUpload(frames);
    expect(processed.mimeType).toBe("image/gif");
    expect((await sharp(processed.data, { animated: true }).metadata()).pages ?? 1).toBe(animated.pages ?? 1);
  });
});

describe("video", () => {
  const ffmpeg = ffmpegPath as string;

  it("comes out playable and with no location, title or device data, without being re-encoded", async () => {
    const source = path.join(work, "clip.mp4");
    const made = spawnSync(ffmpeg, [
      "-hide_banner", "-y", "-f", "lavfi", "-i", "testsrc=duration=1:size=160x120:rate=10", "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
      "-c:v", "mpeg4", "-c:a", "aac", "-shortest",
      "-metadata", "location=+51.5000-000.1250/", "-metadata", "title=Outside the town hall", "-metadata", "artist=A Named Person",
      "-metadata", "com.apple.quicktime.make=ExampleCam", "-movflags", "use_metadata_tags", source,
    ]);
    expect(made.status, made.stderr?.toString().slice(-400)).toBe(0);
    const original = await readFile(source);
    const before = await describeVideo(source);
    expect(before).toMatch(/location\s*:/i);
    expect(before).toContain("A Named Person");

    const processed = await processUpload(original);
    expect([processed.kind, processed.mimeType, processed.metadataStripped]).toEqual(["VIDEO", "video/mp4", true]);
    expect([processed.width, processed.height]).toEqual([160, 120]);
    expect(processed.durationSeconds).toBeGreaterThan(0.5);
    const target = path.join(work, "clip-out.mp4");
    await writeFile(target, processed.data);
    const after = await describeVideo(target);
    for (const leaked of [/location/i, /A Named Person/, /Outside the town hall/, /ExampleCam/, /\+51\.5/]) {
      expect(after).not.toMatch(leaked);
    }
    expect(after).toMatch(/Video: mpeg4/);   // the same picture stream, copied
    expect(after).toMatch(/Audio: aac/);
    for (const leaked of ["A Named Person", "+51.5000", "ExampleCam"]) {
      expect(processed.data.includes(Buffer.from(leaked))).toBe(false);
    }
  }, 60_000);
});

describe("documents", () => {
  it("lose their author, creator and dates", async () => {
    const document = await PDFDocument.create();
    document.addPage([200, 200]);
    document.setAuthor("A Named Person");
    document.setCreator("ExampleWriter 9");
    document.setProducer("ExamplePDF");
    document.setTitle("Minutes of the closed session");
    document.setCreationDate(new Date("2031-05-04T10:11:12Z"));
    const original = Buffer.from(await document.save({ useObjectStreams: false }));
    // (a PDF writes such text as plain bytes or as UTF-16 in hexadecimal: look for either)
    const written = (text: string) => [Buffer.from(text), Buffer.from(Buffer.from(text, "utf16le").swap16().toString("hex").toUpperCase())];
    const holds = (file: Buffer, text: string) => written(text).some((form) => file.includes(form));
    const secrets = ["A Named Person", "ExampleWriter 9", "ExamplePDF", "Minutes of the closed session"];
    for (const secret of secrets) expect(holds(original, secret), `the test PDF really carries "${secret}"`).toBe(true);
    const loaded = await PDFDocument.load(original, { updateMetadata: false });
    expect([loaded.getAuthor(), loaded.getCreator(), loaded.getTitle()]).toEqual(["A Named Person", "ExampleWriter 9", "Minutes of the closed session"]);

    const processed = await processUpload(original);
    expect([processed.kind, processed.mimeType]).toEqual(["DOCUMENT", "application/pdf"]);
    const reread = await PDFDocument.load(processed.data, { updateMetadata: false });
    expect([reread.getAuthor() ?? "", reread.getCreator() ?? "", reread.getProducer() ?? "", reread.getTitle() ?? ""]).toEqual(["", "", "", ""]);
    expect(reread.getCreationDate()?.getTime() ?? 0).toBe(0);
    expect(reread.getPageCount()).toBe(1);
    const plain = Buffer.from(await reread.save({ useObjectStreams: false }));
    for (const secret of secrets) expect(holds(plain, secret), secret).toBe(false);
  });

  it("lose the XMP block that says the same things again", async () => {
    const document = await PDFDocument.create();
    document.addPage([200, 200]);
    const xmp = "<x:xmpmeta xmlns:x='adobe:ns:meta/'><dc:creator>A Named Person</dc:creator></x:xmpmeta>";
    document.catalog.set(PDFName.of("Metadata"), document.context.register(document.context.stream(xmp, { Type: "Metadata", Subtype: "XML" })));
    const original = Buffer.from(await document.save({ useObjectStreams: false }));
    expect(original.includes("A Named Person"), "the test PDF really carries it").toBe(true);
    const processed = await processUpload(original);
    expect(processed.data.includes("A Named Person")).toBe(false);
    expect((await PDFDocument.load(processed.data, { updateMetadata: false })).getPageCount()).toBe(1);
  });
});

describe("what is accepted", () => {
  it("is decided by the file's bytes, not by its name", async () => {
    expect(sniff(await photoWithMetadata("jpeg"))?.mimeType).toBe("image/jpeg");
    expect(sniff(await photoWithMetadata("png"))?.mimeType).toBe("image/png");
    expect(sniff(Buffer.from("%PDF-1.7\n%...."))?.kind).toBe("DOCUMENT");
    for (const notMedia of ["<script>alert(1)</script> pretending to be photo.jpg", "MZ\u0090\u0000 an executable....", "#!/bin/sh\nrm -rf /\n", ""]) {
      expect(sniff(Buffer.from(notMedia, "latin1"))).toBeNull();
      await expect(processUpload(Buffer.from(notMedia, "latin1"))).rejects.toBeInstanceOf(MediaError);
    }
  });

  it("refuses a damaged file and a file over the limit with a sentence, not a crash", async () => {
    const truncated = (await photoWithMetadata("jpeg")).subarray(0, 60);
    await expect(processUpload(truncated)).rejects.toThrow(/could not be read/);
    const huge = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(MAX_BYTES.DOCUMENT)]);
    await expect(processUpload(huge)).rejects.toThrow(/too large/);
  });
});

describe("local storage", () => {
  it("stores, returns and deletes a file by its key", async () => {
    const storage = new LocalStorage(path.join(work, "store"));
    const data = Buffer.from("the file");
    await storage.put("media/ab/cd.jpg", data, "image/jpeg");
    expect((await storage.get("media/ab/cd.jpg"))?.equals(data)).toBe(true);
    expect(await storage.get("media/ab/missing.jpg")).toBeNull();
    await storage.delete("media/ab/cd.jpg");
    expect(await storage.get("media/ab/cd.jpg")).toBeNull();
    await storage.delete("media/ab/cd.jpg");   // deleting what is not there is not an error
  });

  it("never reads or writes outside its own folder", async () => {
    const storage = new LocalStorage(path.join(work, "store"));
    for (const key of ["../outside.txt", "..\\outside.txt", "/etc/passwd", "media/../../outside", "C:\\Windows\\win.ini", "media//double", ""]) {
      await expect(storage.put(key, Buffer.from("x"), "text/plain"), key).rejects.toThrow();
      await expect(storage.get(key), key).rejects.toThrow();
    }
  });
});
