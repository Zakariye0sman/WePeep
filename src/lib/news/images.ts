// The picture that comes with a news story.
//
// The newsrooms' feeds and GNews give each story a picture address. A reader's browser is never sent to that address:
// that would tell the publisher (and whoever serves its pictures) who is reading what here, and could set their
// cookies. Instead this server fetches the picture, makes a small copy, and shows the copy from its own address. So
// the page still loads nothing from any other company.
//
// The picture's address comes from outside, so it is fetched the careful way (lib/factcheck/retrieve.ts: public web
// addresses only, checked again after every redirect, a size limit), and only for a story the News page holds: this is
// not a way to fetch any address someone likes. The copy is re-encoded, which also drops anything hidden in the file.
import sharp from "sharp";

import { fetchPublicFile, type FetchPolicy } from "@/lib/factcheck/retrieve";

export const THUMBNAIL_WIDTH = 640;
const MAX_ORIGINAL_BYTES = 8 * 1024 * 1024;
const KEPT = 300;                          // small copies kept in memory, most recently used last
const FAILED_FOR_MS = 15 * 60 * 1000;      // a picture that could not be had is not asked for again for a while
const AT_ONCE = 4;                         // pictures fetched and resized at the same time

export type PictureFetcher = (url: string) => Promise<{ contentType: string; body: Buffer }>;

const defaultFetch: PictureFetcher = (url) => fetchPublicFile(url, { maxBytes: MAX_ORIGINAL_BYTES, accept: "image/avif,image/webp,image/*;q=0.8", whole: true });

export class NewsPictures {
  private readonly kept = new Map<string, Buffer>();
  private readonly failed = new Map<string, number>();
  private readonly inflight = new Map<string, Promise<Buffer | null>>();
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly fetchPicture: PictureFetcher = defaultFetch,
    private readonly now: () => number = Date.now,
  ) {}

  /** The small copy (WebP) of the picture at this address, or null if there is none to be had. */
  async small(url: string): Promise<Buffer | null> {
    const have = this.kept.get(url);
    if (have) {
      this.kept.delete(url);
      this.kept.set(url, have);   // (used just now: last to be dropped)
      return have;
    }
    if (this.now() < (this.failed.get(url) ?? 0)) return null;
    const running = this.inflight.get(url);
    if (running) return running;
    const work = this.make(url).finally(() => this.inflight.delete(url));
    this.inflight.set(url, work);
    return work;
  }

  private async make(url: string): Promise<Buffer | null> {
    await this.turn();
    try {
      const original = await this.fetchPicture(url);
      if (!/^image\//i.test(original.contentType)) throw new Error("not a picture");
      const small = await sharp(original.body, { failOn: "error", limitInputPixels: 60_000_000 })
        .rotate()
        .resize({ width: THUMBNAIL_WIDTH, withoutEnlargement: true })
        .webp({ quality: 72 })
        .toBuffer();
      this.kept.set(url, small);
      while (this.kept.size > KEPT) this.kept.delete(this.kept.keys().next().value!);
      return small;
    } catch {
      this.failed.set(url, this.now() + FAILED_FOR_MS);
      if (this.failed.size > 2000) this.failed.clear();
      return null;
    } finally {
      this.done();
    }
  }

  /** Waits for a turn: only a few pictures are fetched and resized at once, however many a page asks for. */
  private turn(): Promise<void> {
    if (this.running < AT_ONCE) {
      this.running += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  private done(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.running -= 1;
  }
}

const holder = globalThis as unknown as { prosophicNewsPictures?: { pictures: NewsPictures; fetcher: PictureFetcher } };

export function newsPictures(): NewsPictures {
  // One for the life of the process. (In development, when the fetching code changes, it is made again around the
  // new code, forgetting what failed under the old.)
  if (holder.prosophicNewsPictures?.fetcher !== defaultFetch) holder.prosophicNewsPictures = { pictures: new NewsPictures(defaultFetch), fetcher: defaultFetch };
  return holder.prosophicNewsPictures.pictures;
}

export type { FetchPolicy };
