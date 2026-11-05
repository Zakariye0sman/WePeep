// Makes every picture of the logo from one source, `assets/logo-source.png` (the owner's own artwork: a green P that
// grows like a shoot, in one flat green, on cream): the logo on the pages, the browser-tab icon, a phone's home-screen
// icons, the app manifest's icons, and the one inside the offline page. (The name is typed, not drawn:
// src/lib/site/wordmark.ts.) Run again if the artwork changes:
//   npx tsx scripts/make-icons.ts
//
// Two forms of it (the owner's decision, 4 October 2026):
//   - the ICON, wherever a device shows the app or the site as a tile (a browser tab, a bookmark, a phone's home
//     screen, the app's own icon): the logo inside a rounded square. A browser's is white. The app's is the app's own
//     colour (the owner, 14 October 2026: the icon is the colour of the app, cream as the app is cream, dark as it is
//     dark): cream, the colour of the screen the phone shows while the app opens, so that what is seen as it opens is
//     the logo alone, never a square or a circle around it. The dark ones are for the store apps (docs/decisions/app-plan.md), since the
//     phone keeps the icon of an installed web app as it was installed, and its manifest can name no dark one;
//   - the LOGO on the pages themselves: the mark alone, with nothing behind it.
//
// The artwork arrives on a cream square. The logo is cut out of it first, so that it sits on any page (cream or
// dark) with nothing behind it: the cream goes, including the two openings inside the letter, and the shape keeps
// its soft edge. This works for artwork in one flat colour on a plain background, which the logo is.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

/** What an icon's square is made of: white, in a browser. */
const PLATE = { r: 0xff, g: 0xff, b: 0xff };
/** The app's icons: its white (lib/site/app.ts APP_BACKGROUND, globals.css --paper), and its dark (--paper in dark). */
const PAPER = { r: 0xff, g: 0xff, b: 0xff };
const DARK = { r: 0x0f, g: 0x11, b: 0x10 };
/** How round the square's corners are, as a share of its width. */
const ROUNDING = 0.22;

/**
 * The browser-tab icon, at the sizes a tab, a bookmark and a shortcut use: the smaller the picture, the more of the
 * square the logo takes and the bolder its lines (see bolder()).
 */
const TAB_SIZES = [{ size: 16, fill: 0.82, by: 0.02 }, { size: 32, fill: 0.76, by: 0.008 }, { size: 48, fill: 0.72, by: 0 }];


/**
 * How solid each pixel of an artwork is, from 0 (its paper) to 1 (its ink), and the ink's colour. The artwork is one
 * flat colour on plain paper, so every pixel is the ink seen through some amount of paper (the soft edge of a shape
 * is a blend of the two): how far along the way from paper to ink it is, is how solid it is.
 */
async function solidness(source: string): Promise<{ solid: Float64Array; width: number; height: number; ink: number[] }> {
  const { data, info } = await sharp(source).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  // the artwork's own background: what its corners are
  const corner = [0, 1, 2].map((channel) => Math.round((data[channel] + data[(width - 1) * 3 + channel] + data[(height - 1) * width * 3 + channel] + data[(height * width - 1) * 3 + channel]) / 4));
  // The logo's own colour: the artwork is one flat green on cream, so it is what the pixels furthest from the
  // background have in common.
  const far = (at: number) => Math.hypot(data[at] - corner[0], data[at + 1] - corner[1], data[at + 2] - corner[2]);
  let furthest = 0;
  for (let at = 0; at < data.length; at += 3) furthest = Math.max(furthest, far(at));
  const sum = [0, 0, 0];
  let counted = 0;
  for (let at = 0; at < data.length; at += 3) {
    if (far(at) > furthest * 0.9) {
      sum[0] += data[at];
      sum[1] += data[at + 1];
      sum[2] += data[at + 2];
      counted += 1;
    }
  }
  const ink = sum.map((total) => Math.round(total / counted));
  const span = [ink[0] - corner[0], ink[1] - corner[1], ink[2] - corner[2]];
  const length = span[0] ** 2 + span[1] ** 2 + span[2] ** 2;
  const solid = new Float64Array(width * height);
  for (let at = 0; at < width * height; at += 1) {
    const from = at * 3;
    const along = ((data[from] - corner[0]) * span[0] + (data[from + 1] - corner[1]) * span[1] + (data[from + 2] - corner[2]) * span[2]) / length;
    // (a little slack at each end, so the paper's grain is fully clear and the ink fully solid)
    solid[at] = Math.min(1, Math.max(0, (along - 0.04) / 0.92));
  }
  return { solid, width, height, ink };
}

/**
 * The logo alone, on nothing, in the middle of a square as wide as it is tall; and its green. However solid a pixel
 * is, its colour is the green itself, so no pale fringe is left around the shape when it sits on a dark page.
 */
async function cutOut(source: string): Promise<{ data: Buffer; side: number; ink: number[] }> {
  const { solid, width, height, ink } = await solidness(source);
  const out = Buffer.alloc(width * height * 4);
  let left = width, right = 0, top = height, bottom = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = solid[y * width + x];
      const to = (y * width + x) * 4;
      out[to] = ink[0];
      out[to + 1] = ink[1];
      out[to + 2] = ink[2];
      out[to + 3] = Math.round(alpha * 255);
      if (alpha > 0.5) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  // the mark alone, in the middle of a square
  const markWidth = right - left + 1;
  const markHeight = bottom - top + 1;
  const side = Math.max(markWidth, markHeight);
  const mark = await sharp(out, { raw: { width, height, channels: 4 } }).extract({ left, top, width: markWidth, height: markHeight }).png().toBuffer();
  const square = await sharp({ create: { width: side, height: side, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: mark, left: Math.round((side - markWidth) / 2), top: Math.round((side - markHeight) / 2) }])
    .png()
    .toBuffer();
  return { data: square, side, ink };
}

/**
 * A square picture `size` across with the logo in the middle at `fill` of its width. `plate`: "none", the mark alone;
 * "rounded", on a rounded square of `colour` (clear outside its corners); "square", on `colour` to the edges, for a
 * device that cuts the shape itself (an iPhone rounds its icons; Android cuts a circle or a squircle out of a
 * "maskable" one).
 */
async function icon(logo: Buffer, size: number, fill: number, plate: "none" | "square" | "rounded", colour = PLATE): Promise<Buffer> {
  const inner = Math.round(size * fill);
  const mark = await sharp(logo).resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const offset = Math.round((size - inner) / 2);
  if (plate === "none") {
    // (the pictures the pages load: a palette of the colours actually in the logo makes them a third of the size,
    // with no change the eye can find)
    return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: mark, left: offset, top: offset }])
      .png({ palette: true, quality: 95, effort: 10 })
      .toBuffer();
  }
  const radius = plate === "rounded" ? size * ROUNDING : 0;
  const tile = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="rgb(${colour.r},${colour.g},${colour.b})"/></svg>`);
  const made = sharp(tile).composite([{ input: mark, left: offset, top: offset }]);
  // (a phone's home screen shows no see-through: that icon has no fourth channel at all)
  return plate === "square" ? made.flatten({ background: colour }).removeAlpha().png().toBuffer() : made.png().toBuffer();
}

/**
 * The logo's shape alone, in white on nothing, in the middle of a "maskable" square: for a phone that draws every icon
 * in its own colours (Android's themed icons, dark when the phone is dark). Only the shape counts.
 */
async function silhouette(logo: Buffer, size: number, fill: number): Promise<Buffer> {
  const inner = Math.round(size * fill);
  const shape = await sharp(logo).resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).extractChannel(3).toBuffer();
  const white = await sharp({ create: { width: inner, height: inner, channels: 3, background: { r: 255, g: 255, b: 255 } } }).joinChannel(shape, { raw: undefined }).png().toBuffer();
  const offset = Math.round((size - inner) / 2);
  return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: white, left: offset, top: offset }])
    .png()
    .toBuffer();
}

/**
 * The logo with its lines thickened by `by` (a fraction of its width), for the smallest icons. At a browser tab's
 * 16 pixels the logo's lines are barely a pixel and a half wide and fade into the tab; drawn a little bolder, as
 * type is at small sizes, it stays the same shape and can be seen.
 */
async function bolder(logo: Buffer, by: number): Promise<Buffer> {
  if (by <= 0) return logo;
  const side = 512;
  const grow = Math.max(1, Math.round(side * by));
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  const { data } = await sharp(logo)
    .resize(side - 2 * grow, side - 2 * grow, { fit: "contain", background: clear })
    .extend({ top: grow, bottom: grow, left: grow, right: grow, background: clear })   // (room for the lines to grow into)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let solid = 0;
  while (solid < side * side && data[solid * 4 + 3] !== 255) solid += 1;
  const ink = [data[solid * 4], data[solid * 4 + 1], data[solid * 4 + 2]];
  // The shape alone (how solid each pixel is), softened by as much as the lines are to grow, then made sharp again
  // further out than its edge was: a softened edge falls to about a sixth of solid at that distance.
  const shape = Buffer.alloc(side * side);
  for (let at = 0; at < side * side; at += 1) shape[at] = data[at * 4 + 3];
  const grown = await sharp(shape, { raw: { width: side, height: side, channels: 1 } })
    .blur(grow)
    .linear(4, -4 * 0.16 * 255)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(side * side * 4);
  for (let at = 0; at < side * side; at += 1) {
    out[at * 4] = ink[0];
    out[at * 4 + 1] = ink[1];
    out[at * 4 + 2] = ink[2];
    out[at * 4 + 3] = grown.data[at * grown.info.channels];
  }
  return sharp(out, { raw: { width: side, height: side, channels: 4 } }).png().toBuffer();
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

async function main() {
  const root = process.cwd();
  const { data: logo } = await cutOut(path.join(root, "assets", "logo-source.png"));
  await mkdir(path.join(root, "public", "icons"), { recursive: true });

  // the logo on the pages (the bar at the top, the sign-in page), and a larger one for where it is shown big
  await writeFile(path.join(root, "public", "logo.png"), await icon(logo, 192, 1, "none"));
  await writeFile(path.join(root, "public", "logo-512.png"), await icon(logo, 512, 1, "none"));
  // the browser tab: the icon, the logo inside a white rounded square (the old drawn icon goes)
  await writeFile(path.join(root, "src", "app", "icon.png"), await icon(logo, 96, 0.72, "rounded"));
  await rm(path.join(root, "src", "app", "icon.svg"), { force: true });
  await writeFile(path.join(root, "src", "app", "favicon.ico"), ico(await Promise.all(TAB_SIZES.map(async ({ size, fill, by }) => ({ size, png: await icon(await bolder(logo, by), size, fill, "rounded") })))));
  // an iPhone's home screen (it rounds the corners itself, and shows no see-through): the app's cream
  await writeFile(path.join(root, "src", "app", "apple-icon.png"), await icon(logo, 180, 0.7, "square", PAPER));
  // the app's icons (the manifest's): the rounded square in the app's cream, and "maskable" (Android cuts a circle or
  // a squircle out of it, so the cream fills the square and the mark sits inside the middle four fifths). The phone's
  // opening screen is the same cream (the manifest's background_color), so nothing of either square shows on it.
  await writeFile(path.join(root, "public", "icons", "icon-192.png"), await icon(logo, 192, 0.72, "rounded", PAPER));
  await writeFile(path.join(root, "public", "icons", "icon-512.png"), await icon(logo, 512, 0.72, "rounded", PAPER));
  await writeFile(path.join(root, "public", "icons", "maskable-512.png"), await icon(logo, 512, 0.56, "square", PAPER));
  await writeFile(path.join(root, "public", "icons", "monochrome-512.png"), await silhouette(logo, 512, 0.56));
  // the store apps' icons, light and dark (an iPhone shows the dark one when it is in dark mode: docs/decisions/app-plan.md)
  await mkdir(path.join(root, "assets", "app-icons"), { recursive: true });
  await writeFile(path.join(root, "assets", "app-icons", "light-1024.png"), await icon(logo, 1024, 0.62, "square", PAPER));
  await writeFile(path.join(root, "assets", "app-icons", "dark-1024.png"), await icon(logo, 1024, 0.62, "square", DARK));
  await writeFile(path.join(root, "assets", "app-icons", "android-foreground-432.png"), await icon(logo, 432, 0.56, "none"));

  // the offline page carries its own copy, inside itself, because it can fetch nothing
  const offline = path.join(root, "public", "offline.html");
  const page = await readFile(offline, "utf8");
  const small = (await icon(logo, 128, 1, "none")).toString("base64");
  const withLogo = page.replace(/<!-- logo -->[\s\S]*?<!-- \/logo -->/, `<!-- logo --><img alt="" width="64" height="64" src="data:image/png;base64,${small}"><!-- /logo -->`);
  if (withLogo === page && !page.includes(small)) throw new Error("offline.html has no <!-- logo --> ... <!-- /logo --> to put the logo in");
  await writeFile(offline, withLogo);

  console.log("logo and icons written");
}

void main();
