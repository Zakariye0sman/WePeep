// Makes every picture of the logo from the owner's own artwork (12 November 2026, the name WePeep):
//   - assets/app-icon-master.jpg, the app's icon: the green "We" with its white and black outline, on cream, 3072 square;
//   - assets/logo.png, the same "We" alone, its cream taken away (the logo on the pages, on white and dark alike);
//   - assets/wordmark.png, the whole name "WePeep" in the same lettering, its cream taken away.
// (Made from the owner's PDFs: their pictures taken out, and the cream around the drawing made see-through by a fill
// from the edges, so nothing inside the outline is touched.) Run again if the artwork changes:
//   node scripts/make-icons.ts
//
// Two forms of it (the owner's decision, 4 October 2026):
//   - the ICON, wherever a device shows the app or the site as a tile (a browser tab, a bookmark, a phone's home
//     screen, the app's own icon): the "We" on cream, drawn from the artwork at each size. A phone rounds the corners
//     of a square one itself; a tile shown as it is has its corners rounded here;
//   - the LOGO on the pages themselves: the "We", or the whole name, with nothing behind it.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

/** The cream of the owner's icon (its background, as read from the artwork). */
const CREAM = "#faf7ee";
/** The dark of the app (globals.css --paper in dark): the store apps' dark icon. */
const DARK = "#0f1110";
/** How round a tile's corners are, as a share of its width. */
const ROUNDING = 0.22;
/** How wide the "We" is in the owner's square, as a share of its side (the artwork: 2119 of 3072). */
const IN_SQUARE = 2119 / 3072;

const root = process.cwd();
const art = (name: string) => readFile(path.join(root, "assets", name));
const logo = await art("logo.png");
const wordmark = await art("wordmark.png");

/** A picture of `source`, `width` across (its height follows), sharp at that size. */
const sized = (source: Buffer, width: number) => sharp(source).resize({ width, kernel: "lanczos3" }).png().toBuffer();

/** The "We" in one colour (white, for a phone that colours every icon itself): its shape, filled. */
async function silhouette(width: number, colour: string): Promise<Buffer> {
  const shape = await sharp(logo).resize({ width, kernel: "lanczos3" }).ensureAlpha().extractChannel("alpha").toBuffer();
  const { height } = await sharp(shape).metadata();
  return sharp({ create: { width, height: height!, channels: 3, background: colour } }).joinChannel(shape).png().toBuffer();
}

/**
 * A square picture `size` across with the "We" in its middle: `fill`, its width as a share of the square's. `plate`:
 * "none", the "We" alone; "rounded", on a rounded tile of `colour` (clear outside its corners); "square", on `colour`
 * to the edges, with no see-through at all (a phone's home screen shows none). `ink`: the "We" in one colour instead.
 */
async function icon(size: number, { fill = IN_SQUARE, plate, colour = CREAM, ink }: { fill?: number; plate: "none" | "rounded" | "square"; colour?: string; ink?: string }): Promise<Buffer> {
  const width = Math.round(size * fill);
  const picture = ink ? await silhouette(width, ink) : await sized(logo, width);
  const { height } = await sharp(picture).metadata();
  const left = Math.round((size - width) / 2);
  const top = Math.round((size - height!) / 2);
  const radius = plate === "rounded" ? size * ROUNDING : 0;
  const tile = plate === "none"
    ? sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    : sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="${colour}"/></svg>`));
  const made = tile.composite([{ input: picture, left, top }]);
  return plate === "square" ? made.flatten({ background: colour }).removeAlpha().png().toBuffer() : made.png().toBuffer();
}

/**
 * A favicon.ico: the file a browser asks for by name when a page names no icon, and the one it keeps longest. It
 * holds the icon at the sizes a tab, a bookmark and a shortcut use, each as a PNG.
 */
function ico(pictures: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);   // an icon
  header.writeUInt16LE(pictures.length, 4);
  let offset = 6 + 16 * pictures.length;
  const entries = pictures.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size, 0);
    entry.writeUInt8(size, 1);
    entry.writeUInt16LE(1, 4);    // colour planes
    entry.writeUInt16LE(32, 6);   // bits a pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...pictures.map((picture) => picture.png)]);
}

const write = (to: string[], data: Buffer | string) => writeFile(path.join(root, ...to), data);
await mkdir(path.join(root, "public", "icons"), { recursive: true });
await mkdir(path.join(root, "assets", "app-icons"), { recursive: true });

// the logo on the pages: the "We", and the whole name (sharp at twice and three times the size they are shown)
await write(["public", "logo.png"], await sized(logo, 192));
await write(["public", "logo-512.png"], await sized(logo, 512));
await write(["public", "wordmark.png"], await sized(wordmark, 1200));

// the browser tab and bookmarks: the tile, rounded, the "We" a little larger
await write(["src", "app", "icon.png"], await icon(96, { fill: 0.82, plate: "rounded" }));
const TAB_SIZES = [{ size: 16, fill: 0.92 }, { size: 32, fill: 0.88 }, { size: 48, fill: 0.84 }];
await write(["src", "app", "favicon.ico"], ico(await Promise.all(TAB_SIZES.map(async ({ size, fill }) => ({ size, png: await icon(size, { fill, plate: "rounded" }) })))));
// an iPhone's home screen: the owner's square (it rounds the corners itself)
await write(["src", "app", "apple-icon.png"], await icon(180, { plate: "square" }));
// the app's icons (the manifest's): the tile, rounded, for where it is shown as it is; "maskable", for Android to cut
// its own shape out of, the cream to the edges and the "We" inside the middle four fifths; and the shape alone, in
// white, for a phone that colours every icon itself
await write(["public", "icons", "icon-192.png"], await icon(192, { plate: "rounded" }));
await write(["public", "icons", "icon-512.png"], await icon(512, { plate: "rounded" }));
await write(["public", "icons", "maskable-512.png"], await icon(512, { fill: 0.62, plate: "square" }));
await write(["public", "icons", "monochrome-512.png"], await icon(512, { fill: 0.62, plate: "none", ink: "#ffffff" }));
// the store apps' icons, light and dark (docs/decisions/app-plan.md), and Android's foreground, whose middle two thirds
// are all that every phone shows
await write(["assets", "app-icons", "light-1024.png"], await icon(1024, { plate: "square" }));
await write(["assets", "app-icons", "dark-1024.png"], await icon(1024, { plate: "square", colour: DARK }));
await write(["assets", "app-icons", "android-foreground-432.png"], await icon(432, { fill: 0.54, plate: "none" }));

// the offline page carries its own copy, inside itself, because it can fetch nothing
const offline = path.join(root, "public", "offline.html");
const page = await readFile(offline, "utf8");
const small = (await sized(logo, 176)).toString("base64");
const inline = `<svg width="88" height="${Math.round((88 * 1261) / 2119)}" viewBox="0 0 2119 1261" aria-hidden="true"><image href="data:image/png;base64,${small}" width="2119" height="1261"/></svg>`;
const withLogo = page.replace(/<!-- logo -->[\s\S]*?<!-- \/logo -->/, `<!-- logo -->${inline}<!-- /logo -->`);
if (withLogo === page && !page.includes(inline)) throw new Error("offline.html has no <!-- logo --> ... <!-- /logo --> to put the logo in");
await writeFile(offline, withLogo);

// (the traced drawing of the earlier "We" is not the logo any more)
await rm(path.join(root, "public", "logo.svg"), { force: true });
console.log("logo, name and icons written");
