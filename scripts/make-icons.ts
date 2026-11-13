// Makes every picture of the logo and the icon from the owner's own artwork (12 November 2026, the name WePeep):
//   - assets/peeper.svg, Peeper, WePeep's character, which is the app's icon (the owner, 12 November 2026: "Peeper our
//     app icon as well as our character"): green eyes peeking over a rounded green bar, drawn on cream at each size;
//   - assets/wordmark.png, the whole name "WePeep" in the owner's lettering, its cream taken away: the logo on the pages,
//     its green alone, with no white or black outline (the owner, 13 November 2026), and in the lighter green on the
//     dark look (`lettering`);
//   - assets/logo.png, the green "We" with its outlines: the logo until 13 November 2026, kept with the artwork (and
//     assets/app-icon-master.jpg, the icon until Peeper).
// (The "We" and the name were made from the owner's PDFs: their pictures taken out, and the cream around the drawing
// made see-through by a fill from the edges.) Run again if the artwork changes:
//   node scripts/make-icons.ts
//
// Two forms of it (the owner's decision, 4 October 2026):
//   - the ICON, wherever a device shows the app or the site as a tile (a browser tab, a bookmark, a phone's home
//     screen, the app's own icon): Peeper on cream. A phone rounds the corners of a square one itself; a tile shown as
//     it is has its corners rounded here;
//   - the LOGO on the pages themselves: the whole name, green, with nothing behind it.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

/** The cream behind Peeper (CLAUDE.md: "Cream #FAF8EE only in logo areas"; the owner's drawing of Peeper is on it). */
const CREAM = "#faf8ee";
/** Peeper's green (the logo's), and the lighter green it is on dark (globals.css --peeper). */
const GREEN = "#08753a";
const LIGHTER_GREEN = "#5cd69b";
/** The dark of the app (globals.css --paper in dark): the store apps' dark icon. */
const DARK = "#0f1110";
/** How round a tile's corners are, as a share of its width. */
const ROUNDING = 0.22;
/** How wide Peeper is on the icon, as a share of its side. */
const IN_SQUARE = 0.76;

const root = process.cwd();
const art = (name: string) => readFile(path.join(root, "assets", name));
const wordmark = await art("wordmark.png");
const peeper = (await art("peeper.svg")).toString("utf8");
/** Peeper's drawing is this many units across (its viewBox). */
const PEEPER_ACROSS = 218;

/** Peeper, `width` across, in its green (or another), on nothing: drawn four times as large, then made smaller. */
const peeperAt = (width: number, colour = GREEN) =>
  sharp(Buffer.from(peeper.replaceAll(GREEN, colour)), { density: Math.max(1, (4 * 72 * width) / PEEPER_ACROSS) }).resize({ width, kernel: "lanczos3" }).png().toBuffer();

/**
 * The lettering alone, in one colour: the owner's drawing is green letters inside a white and then a black outline; each
 * of its pixels is kept as much as it is that green (how far its green stands above its red and blue: the fill's is
 * about 58, white's and black's none, and an edge's between), in `colour`, and the rest made see-through. Then cut to
 * the letters.
 */
async function lettering(source: Buffer, colour: string): Promise<Buffer> {
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let at = 0; at < data.length; at += 4) {
    const share = Math.max(0, Math.min(1, (data[at + 1] - Math.max(data[at], data[at + 2])) / 50)) * (data[at + 3] / 255);
    if (share <= 0) continue;
    out[at] = red;
    out[at + 1] = green;
    out[at + 2] = blue;
    out[at + 3] = Math.round(share * 255);
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).trim({ threshold: 1 }).png().toBuffer();
}
const name = await lettering(wordmark, GREEN);
const nameOnDark = await lettering(wordmark, LIGHTER_GREEN);

/**
 * The logo whole (the owner, 13 November 2026: "our logo is also Peeper beside the plain green logo"), `width` across:
 * Peeper as tall as the name's capitals, its bar on the letters' line, then the name; drawn as components/shell/logo.tsx
 * draws it (the same measures), on nothing.
 */
async function lockup(width: number): Promise<Buffer> {
  const [baseline, caps, gap] = [0.74, 0.075, 26];
  const tall = 86 / (baseline - caps);
  const { width: nameW = 1, height: nameH = 1 } = await sharp(name).metadata();
  const wide = (tall * nameW) / nameH;
  const across = 218 + gap + wide;
  const picture = (await sizedIn(name, Math.round((width * wide) / across) * 2, GREEN)).toString("base64");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${across.toFixed(1)} ${tall.toFixed(1)}" width="${width}" height="${Math.round((width * tall) / across)}">
    <g transform="translate(0 ${(caps * tall).toFixed(1)})">
      <g fill="none" stroke="${GREEN}" stroke-width="13"><circle cx="69" cy="40" r="33"/><circle cx="147" cy="40" r="33"/></g>
      <circle cx="82" cy="31" r="16" fill="${GREEN}"/><circle cx="160" cy="31" r="16" fill="${GREEN}"/>
      <circle cx="84" cy="24.6" r="3.2" fill="#ffffff"/><circle cx="162" cy="24.6" r="3.2" fill="#ffffff"/>
      <rect x="0" y="42" width="218" height="44" rx="22" fill="${GREEN}"/>
    </g>
    <image x="${218 + gap}" y="0" width="${wide.toFixed(1)}" height="${tall.toFixed(1)}" xlink:href="data:image/png;base64,${picture}"/>
  </svg>`;
  return sharp(Buffer.from(svg), { density: 288 }).resize({ width, kernel: "lanczos3" }).png().toBuffer();
}

/** The lettering made smaller: its edges softened as they should be, its colour put back exactly (making a picture
 *  smaller shifts a colour a little where it meets see-through). */
async function sizedIn(source: Buffer, width: number, colour: string): Promise<Buffer> {
  const { data, info } = await sharp(source).resize({ width, kernel: "lanczos3" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));
  for (let at = 0; at < data.length; at += 4) [data[at], data[at + 1], data[at + 2]] = [red, green, blue];
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

/** Peeper in one colour (white, for a phone that colours every icon itself): its shape, filled. */
async function silhouette(width: number, colour: string): Promise<Buffer> {
  const shape = await sharp(await peeperAt(width)).ensureAlpha().extractChannel("alpha").toBuffer();
  const { height } = await sharp(shape).metadata();
  return sharp({ create: { width, height: height!, channels: 3, background: colour } }).joinChannel(shape).png().toBuffer();
}

/**
 * A square picture `size` across with Peeper in its middle: `fill`, its width as a share of the square's. `plate`:
 * "none", Peeper alone; "rounded", on a rounded tile of `colour` (clear outside its corners); "square", on `colour` to
 * the edges, with no see-through at all (a phone's home screen shows none). `ink`: Peeper in one colour instead;
 * `green`: Peeper's own green, or the lighter one it is on dark.
 */
async function icon(size: number, { fill = IN_SQUARE, plate, colour = CREAM, ink, green = GREEN }: { fill?: number; plate: "none" | "rounded" | "square"; colour?: string; ink?: string; green?: string }): Promise<Buffer> {
  const width = Math.round(size * fill);
  const picture = ink ? await silhouette(width, ink) : await peeperAt(width, green);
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

// the logo on the pages: the name, green, at the top of a page (logo.png) and as large as it is shown anywhere
// (wordmark.png), sharp at twice and three times the size they are shown; the same in the lighter green, for the dark
// look; and for the coming-soon page (logo-512.png)
await write(["public", "logo.png"], await sizedIn(name, 192, GREEN));
await write(["public", "logo-dark.png"], await sizedIn(nameOnDark, 192, LIGHTER_GREEN));
// (the coming-soon page's: the logo whole, Peeper beside the name, as components/shell/logo.tsx draws it)
await write(["public", "logo-512.png"], await lockup(512));
await write(["public", "wordmark.png"], await sizedIn(name, 1200, GREEN));
await write(["public", "wordmark-dark.png"], await sizedIn(nameOnDark, 1200, LIGHTER_GREEN));
const { width: nameWidth, height: nameHeight } = await sharp(name).metadata();
console.log(`the name is ${nameWidth} by ${nameHeight} (components/shell/logo.tsx, NAME_WIDTH and NAME_HEIGHT)`);

// the browser tab and bookmarks: the tile, rounded, Peeper a little larger
await write(["src", "app", "icon.png"], await icon(96, { fill: 0.82, plate: "rounded" }));
const TAB_SIZES = [{ size: 16, fill: 0.92 }, { size: 32, fill: 0.88 }, { size: 48, fill: 0.84 }];
await write(["src", "app", "favicon.ico"], ico(await Promise.all(TAB_SIZES.map(async ({ size, fill }) => ({ size, png: await icon(size, { fill, plate: "rounded" }) })))));
// an iPhone's home screen: the owner's square (it rounds the corners itself)
await write(["src", "app", "apple-icon.png"], await icon(180, { plate: "square" }));
// the app's icons (the manifest's): the tile, rounded, for where it is shown as it is; "maskable", for Android to cut
// its own shape out of, the cream to the edges and Peeper inside the middle four fifths; and the shape alone, in
// white, for a phone that colours every icon itself
await write(["public", "icons", "icon-192.png"], await icon(192, { plate: "rounded" }));
await write(["public", "icons", "icon-512.png"], await icon(512, { plate: "rounded" }));
await write(["public", "icons", "maskable-512.png"], await icon(512, { fill: 0.62, plate: "square" }));
await write(["public", "icons", "monochrome-512.png"], await icon(512, { fill: 0.62, plate: "none", ink: "#ffffff" }));
// the store apps' icons, light and dark (docs/decisions/app-plan.md), and Android's foreground, whose middle two thirds
// are all that every phone shows
await write(["assets", "app-icons", "light-1024.png"], await icon(1024, { plate: "square" }));
await write(["assets", "app-icons", "dark-1024.png"], await icon(1024, { plate: "square", colour: DARK, green: LIGHTER_GREEN }));
await write(["assets", "app-icons", "android-foreground-432.png"], await icon(432, { fill: 0.54, plate: "none" }));

// the offline page carries its own picture, inside itself, because it can fetch nothing: Peeper, sleepy (the owner,
// 12 November 2026: "Offline: sleepy, half-closed eyes"), drawn as components/peeper/peeper.tsx draws it, in the page's
// own --peeper green
const offline = path.join(root, "public", "offline.html");
const page = await readFile(offline, "utf8");
// (no clipping, which would need url(): the lowered pupil sits inside its ring, and the lid is the top of the eye's
// opening down to a straight edge, an arc and a line)
const eye = (x: number) =>
  `<circle cx="${x + 4}" cy="38" r="14"/><circle cx="${x + 6}" cy="32.4" r="3.2" fill="#ffffff"/><path d="M ${x - 24.19} 28 A 27 27 0 0 1 ${x + 24.19} 28 Z"/>`;
const inline = `<svg class="peeper" width="132" height="52" viewBox="0 0 218 86" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="13"><circle cx="69" cy="40" r="33"/><circle cx="147" cy="40" r="33"/></g><g fill="currentColor">${eye(69)}${eye(147)}<rect y="42" width="218" height="44" rx="22"/></g></svg>`;
const withLogo = page.replace(/<!-- logo -->[\s\S]*?<!-- \/logo -->/, `<!-- logo -->${inline}<!-- /logo -->`);
if (withLogo === page && !page.includes(inline)) throw new Error("offline.html has no <!-- logo --> ... <!-- /logo --> to put the logo in");
await writeFile(offline, withLogo);

// (the traced drawing of the earlier "We" is not the logo any more)
await rm(path.join(root, "public", "logo.svg"), { force: true });
console.log("logo, name and icons (Peeper) written");
