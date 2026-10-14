// A small picture of an uploaded picture or video (for a video: one of its first moments), for the places that show
// many at once: the bubbles on the Discover page's map, and what a video shows before it plays.
//
// It is made when first asked for, from the file as it is stored (so with faces already blurred where that was asked,
// and carrying no metadata), and kept in memory only. Nothing more is written to storage, so there is nothing more to
// delete when a post goes; who may see it is decided each time, exactly as for the file itself (lib/media/serve.ts).
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";

import { runFfmpeg, sniff } from "@/lib/media/process";

/** A small picture fits inside a square this many pixels a side (a map's bubble on a sharp phone screen needs 170). */
export const SMALL_SIDE = 240;
const KEPT = 300;
const AT_ONCE = 2;
const TIME_LIMIT_MS = 20_000;

/** One of a video's first pictures, the right way up. (A tenth of a second in: the very first is often black.) */
async function firstPicture(video: Buffer): Promise<Buffer | null> {
  const sniffed = sniff(video);
  if (sniffed?.kind !== "VIDEO") return null;
  const work = await mkdtemp(path.join(tmpdir(), "prosophic-small-"));
  const source = path.join(work, `in.${sniffed.extension}`);
  const target = path.join(work, "out.png");
  try {
    await writeFile(source, video);
    // (a clip shorter than that tenth of a second has nothing there: its very first picture is taken instead)
    for (const from of ["0.1", "0"]) {
      const result = await runFfmpeg(
        ["-hide_banner", "-nostdin", "-y", "-ss", from, "-i", source, "-map", "0:v:0", "-frames:v", "1", "-vf", `scale=w=${SMALL_SIDE * 2}:h=${SMALL_SIDE * 2}:force_original_aspect_ratio=decrease`, target],
        { timeoutMs: TIME_LIMIT_MS },
      );
      const made = result.code === 0 ? await readFile(target).catch(() => null) : null;
      if (made?.length) return made;
    }
    return null;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** The small picture of a stored file, as a JPEG. Null when none can be made of it. */
export async function makeSmall(kind: "IMAGE" | "VIDEO", file: Buffer): Promise<Buffer | null> {
  try {
    const picture = kind === "VIDEO" ? await firstPicture(file) : file;
    if (!picture) return null;
    return await sharp(picture, { failOn: "none", limitInputPixels: 100_000_000 })
      .rotate()
      .resize({ width: SMALL_SIDE, height: SMALL_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 72 })
      .toBuffer();
  } catch {
    return null;
  }
}

/** Small pictures, made a few at a time and kept (the most recently asked for) while the server runs. */
export class SmallPictures {
  private readonly kept = new Map<string, Buffer>();
  private readonly inflight = new Map<string, Promise<Buffer | null>>();
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly make: typeof makeSmall = makeSmall) {}

  /** `file`: reads the stored file, and is called only when the small picture has to be made. */
  async get(id: string, kind: "IMAGE" | "VIDEO", file: () => Promise<Buffer | null>): Promise<Buffer | null> {
    const have = this.kept.get(id);
    if (have) {
      this.kept.delete(id);
      this.kept.set(id, have);
      return have;
    }
    const running = this.inflight.get(id);
    if (running) return running;
    const work = this.load(id, kind, file).finally(() => this.inflight.delete(id));
    this.inflight.set(id, work);
    return work;
  }

  private async load(id: string, kind: "IMAGE" | "VIDEO", file: () => Promise<Buffer | null>): Promise<Buffer | null> {
    if (this.running >= AT_ONCE) await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.running += 1;
    try {
      const stored = await file();
      const small = stored ? await this.make(kind, stored) : null;
      if (small) {
        this.kept.set(id, small);
        while (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value!);
      }
      return small;
    } catch {
      return null;
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running -= 1;
    }
  }
}

const holder = globalThis as unknown as { prosophicSmallPictures?: SmallPictures };

export function smallPictures(): SmallPictures {
  holder.prosophicSmallPictures ??= new SmallPictures();
  return holder.prosophicSmallPictures;
}
