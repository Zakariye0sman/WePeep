// Makes every picture of the logo from one drawing, assets/logo.svg: the green "We" of the app's icon as the owner
// made it (November 2026, assets/app-icon-master.jpg, traced by scripts/trace-logo.mjs). The logo on the pages, the
// browser-tab icon, a phone's home-screen icons, the app manifest's icons, the store apps' icons, and the one inside
// the offline page. Run again if the drawing changes:
//   node scripts/make-icons.ts
//
// Two forms of it (the owner's decision, 4 October 2026):
//   - the ICON, wherever a device shows the app or the site as a tile (a browser tab, a bookmark, a phone's home
//     screen, the app's own icon): the owner's own, the mark on cream, where it sits in their square (MASTER), drawn
//     sharp from the drawing at each size. A phone rounds the corners of a square one itself ("Phones round the
//     corners for you, so the master file stays square"); a tile shown as it is has its corners rounded here;
//   - the LOGO on the pages themselves: the mark alone, with nothing behind it, so it sits on white and on dark alike.
import { readFile, rm, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

/** The cream of the owner's icon (its background, as traced: scripts/trace-logo.mjs). */
const CREAM = "#faf7ee";
/** The dark of the app (globals.css --paper in dark): the store apps' dark icon. */
const DARK = "#0f1110";
/** Where the mark sits in the owner's square, as shares of its side (scripts/trace-logo.mjs says it). */
const MASTER = { left: 0.1707, top: 0.3422, width: 0.6703 };
/** How round a tile's corners are, as a share of its width. */
const ROUNDING = 0.22;

const root = process.cwd();
const drawing = await readFile(path.join(root, "assets", "logo.svg"), "utf8");
const [, , VIEW_WIDTH, VIEW_HEIGHT] = /viewBox="([^"]+)"/.exec(drawing)![1].split(" ").map(Number);
const GREEN = /fill="(#[0-9a-f]{6})"/i.exec(drawing)![1];

/**
 * The mark, `width` across, on nothing. `colour`: another colour for it (white, for a phone's own colouring). `bolder`:
 * its lines thickened by this many of the drawing's units each side, for the smallest icons: at a browser tab's 16
 * pixels the mark's lines fade into the tab, and drawn a little bolder, as type is at small sizes, it can be seen.
 */
async function mark(width: number, colour = GREEN, bolder = 0): Promise<Buffer> {
  const pad = bolder;
  const svg = drawing
    .replace(/viewBox="[^"]+"/, `viewBox="${-pad} ${-pad} ${VIEW_WIDTH + 2 * pad} ${VIEW_HEIGHT + 2 * pad}"`)
    .replace(/fill="#[0-9a-f]{6}"/i, `fill="${colour}"${bolder ? ` stroke="${colour}" stroke-width="${2 * bolder}" stroke-linejoin="round"` : ""}`);
  const height = Math.round((width * (VIEW_HEIGHT + 2 * pad)) / (VIEW_WIDTH + 2 * pad));
  // (drawn four times as large, then made smaller: smoother edges, above all at a browser tab's 16 pixels)
  return sharp(Buffer.from(svg), { density: Math.max(1, (4 * 72 * width) / (VIEW_WIDTH + 2 * pad)) }).resize(width, height, { kernel: "lanczos3" }).png().toBuffer();
}

/**
 * A square picture `size` across with the mark in it: `fill`, its width as a share of the square's; centred where the
 * owner's master has it, unless `centred`. `plate`: "none", the mark alone; "rounded", on a rounded tile of
 * `colour` (clear outside its corners); "square", on `colour` to the edges, with no see-through at all (a phone's
 * home screen shows none).
 */
async function icon(size: number, { fill = MASTER.width, plate, colour = CREAM, centred = false, bolder = 0, ink = GREEN }: { fill?: number; plate: "none" | "rounded" | "square"; colour?: string; centred?: boolean; bolder?: number; ink?: string }): Promise<Buffer> {
  const width = Math.round(size * fill);
  const picture = await mark(width, ink, bolder);
  const { height } = await sharp(picture).metadata();
  const middleX = centred ? 0.5 : MASTER.left + MASTER.width / 2;
  const middleY = centred ? 0.5 : MASTER.top + (MASTER.width * VIEW_HEIGHT) / VIEW_WIDTH / 2;
  const left = Math.round(size * middleX - width / 2);
  const top = Math.round(size * middleY - height! / 2);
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

// the logo on the pages: the drawing itself, and pictures of it for where a drawing will not do (the coming-soon page)
await write(["public", "logo.svg"], drawing);
await write(["public", "logo.png"], await mark(192));
await write(["public", "logo-512.png"], await mark(512));

// the browser tab and bookmarks: the tile, rounded, the mark a little larger and, at the smallest sizes, bolder
await write(["src", "app", "icon.png"], await icon(96, { fill: 0.8, plate: "rounded", centred: true }));
const TAB_SIZES = [{ size: 16, fill: 0.88, bolder: 22 }, { size: 32, fill: 0.84, bolder: 10 }, { size: 48, fill: 0.8, bolder: 0 }];
await write(["src", "app", "favicon.ico"], ico(await Promise.all(TAB_SIZES.map(async ({ size, fill, bolder }) => ({ size, png: await icon(size, { fill, plate: "rounded", centred: true, bolder }) })))));
// an iPhone's home screen: the owner's square (it rounds the corners itself)
await write(["src", "app", "apple-icon.png"], await icon(180, { plate: "square" }));
// the app's icons (the manifest's): the tile, rounded, for where it is shown as it is; and "maskable", for Android to
// cut its own shape out of, the cream to the edges and the mark inside the middle four fifths; and the shape alone, in
// white, for a phone that colours every icon itself
await write(["public", "icons", "icon-192.png"], await icon(192, { plate: "rounded" }));
await write(["public", "icons", "icon-512.png"], await icon(512, { plate: "rounded" }));
await write(["public", "icons", "maskable-512.png"], await icon(512, { fill: 0.62, plate: "square" }));
await write(["public", "icons", "monochrome-512.png"], await icon(512, { fill: 0.62, plate: "none", ink: "#ffffff" }));
// the store apps' icons, light and dark (docs/decisions/app-plan.md), and Android's foreground, whose middle two thirds
// are all that every phone shows
await write(["assets", "app-icons", "light-1024.png"], await icon(1024, { plate: "square" }));
await write(["assets", "app-icons", "dark-1024.png"], await icon(1024, { plate: "square", colour: DARK }));
await write(["assets", "app-icons", "android-foreground-432.png"], await icon(432, { fill: 0.54, plate: "none", centred: true }));

// the offline page carries its own copy, inside itself, because it can fetch nothing
const offline = path.join(root, "public", "offline.html");
const page = await readFile(offline, "utf8");
// (drawn inside the page itself, which needs no namespace: the page names no address of anywhere at all)
const inline = drawing.trim().replace(' xmlns="http://www.w3.org/2000/svg"', "").replace("<svg ", `<svg width="88" height="${Math.round((88 * VIEW_HEIGHT) / VIEW_WIDTH)}" aria-hidden="true" `);
const withLogo = page.replace(/<!-- logo -->[\s\S]*?<!-- \/logo -->/, `<!-- logo -->${inline}<!-- /logo -->`);
if (withLogo === page && !page.includes(inline)) throw new Error("offline.html has no <!-- logo --> ... <!-- /logo --> to put the logo in");
await writeFile(offline, withLogo);

// (the old artwork, a P, is not the logo any more)
await rm(path.join(root, "assets", "logo-source.png"), { force: true });
console.log("logo and icons written");
