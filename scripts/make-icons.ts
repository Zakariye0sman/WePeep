// Makes every picture of the logo from one source, `assets/logo-source.png` (the owner's own artwork: a green P that
// grows like a shoot, in one flat green, on cream): the logo on the pages, the browser-tab icon, a phone's home-screen
// icons, the app manifest's icons, and the one inside the offline page. And the name, from the owner's lettering of
// it, `assets/wordmark-source.png`, with the logo as its P (see wordmark()). Run again if either artwork changes:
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
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

/** What an icon's square is made of: white, in a browser. */
const PLATE = { r: 0xff, g: 0xff, b: 0xff };
/** The app's icons: its cream (lib/site/app.ts APP_BACKGROUND, globals.css --paper), and its dark (--paper in dark). */
const CREAM = { r: 0xf7, g: 0xf2, b: 0xe7 };
const DARK = { r: 0x14, g: 0x12, b: 0x0f };
/** How round the square's corners are, as a share of its width. */
const ROUNDING = 0.22;

/**
 * The browser-tab icon, at the sizes a tab, a bookmark and a shortcut use: the smaller the picture, the more of the
 * square the logo takes and the bolder its lines (see bolder()).
 */
const TAB_SIZES = [{ size: 16, fill: 0.82, by: 0.02 }, { size: 32, fill: 0.76, by: 0.008 }, { size: 48, fill: 0.72, by: 0 }];

/** How wide the picture of the name is made, in pixels: three times the widest it is shown (24rem, as the app opens). */
const WORDMARK_WIDTH = 1200;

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

type Shape = { id: number; area: number; left: number; right: number; top: number; bottom: number; middle: number };

/**
 * The separate shapes in an artwork (its pixels that are more solid than not, where they touch), from left to right,
 * and which shape each pixel is part of. Specks of the paper's grain are not shapes.
 */
function shapesIn(solid: Float64Array, width: number, height: number): { shapes: Shape[]; owner: Int32Array } {
  const owner = new Int32Array(width * height);
  const found: Shape[] = [];
  const waiting: number[] = [];
  for (let start = 0; start < width * height; start += 1) {
    if (solid[start] <= 0.5 || owner[start]) continue;
    const shape: Shape = { id: found.length + 1, area: 0, left: width, right: 0, top: height, bottom: 0, middle: 0 };
    let across = 0;
    owner[start] = shape.id;
    waiting.push(start);
    while (waiting.length) {
      const at = waiting.pop()!;
      const x = at % width;
      const y = Math.floor(at / width);
      shape.area += 1;
      across += x;
      shape.left = Math.min(shape.left, x);
      shape.right = Math.max(shape.right, x);
      shape.top = Math.min(shape.top, y);
      shape.bottom = Math.max(shape.bottom, y);
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (solid[next] > 0.5 && !owner[next]) {
            owner[next] = shape.id;
            waiting.push(next);
          }
        }
      }
    }
    shape.middle = across / shape.area;
    found.push(shape);
  }
  const least = (width * height) / 20000;
  return { shapes: found.filter((shape) => shape.area > least).sort((a, b) => a.left - b.left), owner };
}

/**
 * The name, from the owner's lettering of it (`assets/wordmark-source.png`, 10 October 2026: "Prosophic" in one flat
 * green on cream, its P drawn like the logo), with two things changed, as the owner asked:
 *   - its P is the site's own logo, the one at the top of the page and in the browser tab: as tall as the P it
 *     replaces and ending where that ended, as bold as the logo is in the 32-pixel tab icon (which is as bold as the
 *     letters are; the logo as drawn on the pages is a little lighter than them);
 *   - each dot is set over the middle of its stem (the i's was a few pixels to the left).
 * Written: the name whole (public/wordmark.png, for the foot of the website), and the same picture in two parts, the
 * logo and the letters after it (public/wordmark-mark.png, public/wordmark-name.png, for the app's opening, where the
 * letters come out of the logo), all in the logo's green; and their measurements, src/lib/site/wordmark.ts.
 */
async function wordmark(root: string, logo: Buffer, ink: number[]) {
  const source = path.join(root, "assets", "wordmark-source.png");
  const { solid, width, height } = await solidness(source);
  const { shapes, owner } = shapesIn(solid, width, height);
  if (shapes.length < 2) throw new Error(`${source}: no letters found`);
  const [letterP, next] = shapes;

  // Only the letters are kept, with their soft edges: what is not within a few pixels of one goes (the paper's grain).
  const edge = 3;
  const kept = new Set(shapes.map((shape) => shape.id));
  const near = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!kept.has(owner[y * width + x])) continue;
      for (let dy = -edge; dy <= edge; dy += 1) {
        if (y + dy < 0 || y + dy >= height) continue;
        near.fill(1, (y + dy) * width + Math.max(0, x - edge), (y + dy) * width + Math.min(width, x + edge + 1));
      }
    }
  }
  for (let at = 0; at < width * height; at += 1) if (!near[at]) solid[at] = 0;

  // Each dot over the middle of its stem: a small shape with a taller one under it, overlapping it across. Where each
  // is, is the middle of its ink, its soft edge counted for as much ink as it has: to a fraction of a pixel, as whole
  // pixels of the lettering are a fraction of one where the name is shown.
  const inkMiddle = (fromX: number, toX: number, fromY: number, toY: number) => {
    let [weighted, ink] = [0, 0];
    for (let y = fromY; y <= toY; y += 1) {
      for (let x = fromX; x <= toX; x += 1) {
        weighted += solid[y * width + x] * x;
        ink += solid[y * width + x];
      }
    }
    return weighted / ink;
  };
  for (const dot of shapes) {
    const stem = shapes.find((shape) => shape.top > dot.bottom && shape.left <= dot.right && shape.right >= dot.left && shape.bottom - shape.top > 2 * (dot.bottom - dot.top) && shape.area > dot.area);
    if (!stem) continue;
    // (the stem just under the dot: from a twentieth to a fifth of the way down it, its run of ink nearest the dot)
    const [fromY, toY] = [stem.top + Math.round((stem.bottom - stem.top) / 20), stem.top + Math.round((stem.bottom - stem.top) / 5)];
    const row = Math.round((fromY + toY) / 2) * width;
    const dotMiddle = inkMiddle(dot.left - edge, dot.right + edge, dot.top - edge, dot.bottom + edge);
    let middle: number | null = null;
    for (let x = stem.left; x <= stem.right; x += 1) {
      if (owner[row + x] !== stem.id || owner[row + x - 1] === stem.id) continue;
      let end = x;
      while (end < stem.right && owner[row + end + 1] === stem.id) end += 1;
      const runMiddle = inkMiddle(x - edge, end + edge, fromY, toY);
      if (middle === null || Math.abs(runMiddle - dotMiddle) < Math.abs(middle - dotMiddle)) middle = runMiddle;
    }
    const by = middle === null ? 0 : middle - dotMiddle;
    if (Math.abs(by) < 0.05) continue;
    const [whole, part] = [Math.floor(by), by - Math.floor(by)];
    // moved with its soft edge, into paper that belongs to no other shape
    const [left, right, top, bottom] = [dot.left - edge, dot.right + edge, dot.top - edge, dot.bottom + edge];
    for (let y = top; y <= bottom; y += 1) {
      for (let x = Math.min(left, left + whole); x <= Math.max(right, right + whole + 1); x += 1) {
        if (owner[y * width + x] && owner[y * width + x] !== dot.id) throw new Error(`${source}: the dot at ${dot.left},${dot.top} is too close to another shape to be moved`);
      }
    }
    const across = right - left + 1;
    const piece = new Float64Array(across * (bottom - top + 1));
    for (let y = top; y <= bottom; y += 1) {
      for (let x = left; x <= right; x += 1) {
        piece[(y - top) * across + (x - left)] = solid[y * width + x];
        solid[y * width + x] = 0;
      }
    }
    // (each pixel where it lands is a blend of the two it falls between)
    const at = (y: number, x: number) => (x < left || x > right ? 0 : piece[(y - top) * across + (x - left)]);
    for (let y = top; y <= bottom; y += 1) {
      for (let x = left; x <= right + 1; x += 1) solid[y * width + x + whole] = (1 - part) * at(y, x) + part * at(y, x - 1);
    }
  }

  // The P goes, and the logo takes its place.
  const cut = Math.floor((letterP.right + next.left) / 2);
  for (let y = 0; y < height; y += 1) solid.fill(0, y * width, y * width + cut);
  const bold = await bolder(logo, TAB_SIZES.find((tab) => tab.size === 32)!.by);
  const shape = await sharp(bold).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  let [boxLeft, boxRight, boxTop, boxBottom] = [shape.info.width, 0, shape.info.height, 0];
  for (let y = 0; y < shape.info.height; y += 1) {
    for (let x = 0; x < shape.info.width; x += 1) {
      if (!shape.data[y * shape.info.width + x]) continue;
      [boxLeft, boxRight, boxTop, boxBottom] = [Math.min(boxLeft, x), Math.max(boxRight, x), Math.min(boxTop, y), Math.max(boxBottom, y)];
    }
  }
  const tall = letterP.bottom - letterP.top + 1;
  const mark = await sharp(shape.data, { raw: { width: shape.info.width, height: shape.info.height, channels: 1 } })
    .extract({ left: boxLeft, top: boxTop, width: boxRight - boxLeft + 1, height: boxBottom - boxTop + 1 })
    .resize({ height: tall })
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const markLeft = letterP.right - mark.info.width + 1;
  for (let y = 0; y < tall; y += 1) {
    for (let x = 0; x < mark.info.width; x += 1) {
      const at = (letterP.top + y) * width + markLeft + x;
      solid[at] = Math.max(solid[at], mark.data[y * mark.info.width + x] / 255);
    }
  }

  // The name alone, with room for its soft edges, in the logo's green, at the width it is made.
  let [left, right, top, bottom] = [width, 0, height, 0];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (solid[y * width + x] <= 0) continue;
      [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
    }
  }
  // (only how solid it is is made smaller; the colour is the green everywhere, so it stays exactly the green)
  const [cropWidth, cropHeight] = [right - left + 1, bottom - top + 1];
  const shapeOnly = Buffer.alloc(cropWidth * cropHeight);
  for (let y = 0; y < cropHeight; y += 1) {
    for (let x = 0; x < cropWidth; x += 1) shapeOnly[y * cropWidth + x] = Math.round(solid[(top + y) * width + left + x] * 255);
  }
  const small = await sharp(shapeOnly, { raw: { width: cropWidth, height: cropHeight, channels: 1 } }).resize({ width: WORDMARK_WIDTH }).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  const [W, H] = [small.info.width, small.info.height];
  const whole = { data: Buffer.alloc(W * H * 4) };
  for (let pixel = 0; pixel < W * H; pixel += 1) {
    [whole.data[pixel * 4], whole.data[pixel * 4 + 1], whole.data[pixel * 4 + 2]] = ink;
    whole.data[pixel * 4 + 3] = small.data[pixel];
  }
  const scale = W / cropWidth;
  // the logo's part ends half way between it and the next letter, where there is only paper
  const split = Math.round(((letterP.right + next.left) / 2 - left) * scale);
  // (with a palette, as the logo's pictures have, and an exact one: every pixel is the one green, only more or less
  // see-through, so there are fewer colours than a palette holds and each is kept as it is, with nothing mixed in.
  // The two parts are cut from the finished whole, so that side by side they are it.)
  const exact = { palette: true, quality: 100, dither: 0, colours: 256, effort: 10 } as const;
  const wholePng = await sharp(whole.data, { raw: { width: W, height: H, channels: 4 } }).png(exact).toBuffer();
  const finished = await sharp(wholePng).ensureAlpha().raw().toBuffer();
  const part = (from: number, to: number) => sharp(finished, { raw: { width: W, height: H, channels: 4 } }).extract({ left: from, top: 0, width: to - from, height: H }).png(exact).toBuffer();
  const [logoPng, lettersPng] = await Promise.all([part(0, split), part(split, W)]);
  await writeFile(path.join(root, "public", "wordmark.png"), wholePng);
  await writeFile(path.join(root, "public", "wordmark-mark.png"), logoPng);
  await writeFile(path.join(root, "public", "wordmark-name.png"), lettersPng);
  const share = (pixels: number) => Number((pixels / W).toFixed(4));
  const measured = {
    width: W,
    height: H,
    split: share(split),
    markMiddle: share(((markLeft + letterP.right) / 2 - left) * scale),
    version: createHash("sha256").update(wholePng).update(logoPng).update(lettersPng).digest("hex").slice(0, 8),
  };
  const fields = Object.entries(measured).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join(", ");
  await writeFile(
    path.join(root, "src", "lib", "site", "wordmark.ts"),
    `// Written by scripts/make-icons.ts (npx tsx scripts/make-icons.ts) from assets/wordmark-source.png: not edited by hand.

/**
 * The name as a picture, the logo as its P: whole (public/wordmark.png), and the same picture in two parts side by
 * side, the logo (public/wordmark-mark.png) and the letters after it (public/wordmark-name.png). \`width\`, \`height\`:
 * the whole picture's, in pixels. \`split\`: where the logo's part ends, as a share of the width. \`markMiddle\`: the
 * middle of the logo, likewise. \`version\`: changes whenever the pictures do; it is in their addresses, so that a
 * browser may keep them for good (next.config.ts).
 */
export const WORDMARK = { ${fields} } as const;
`,
  );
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
  const { data: logo, ink } = await cutOut(path.join(root, "assets", "logo-source.png"));
  await mkdir(path.join(root, "public", "icons"), { recursive: true });

  // the logo on the pages (the bar at the top, the sign-in page), and a larger one for where it is shown big
  await writeFile(path.join(root, "public", "logo.png"), await icon(logo, 192, 1, "none"));
  await writeFile(path.join(root, "public", "logo-512.png"), await icon(logo, 512, 1, "none"));
  // the browser tab: the icon, the logo inside a white rounded square (the old drawn icon goes)
  await writeFile(path.join(root, "src", "app", "icon.png"), await icon(logo, 96, 0.72, "rounded"));
  await rm(path.join(root, "src", "app", "icon.svg"), { force: true });
  await writeFile(path.join(root, "src", "app", "favicon.ico"), ico(await Promise.all(TAB_SIZES.map(async ({ size, fill, by }) => ({ size, png: await icon(await bolder(logo, by), size, fill, "rounded") })))));
  // an iPhone's home screen (it rounds the corners itself, and shows no see-through): the app's cream
  await writeFile(path.join(root, "src", "app", "apple-icon.png"), await icon(logo, 180, 0.7, "square", CREAM));
  // the app's icons (the manifest's): the rounded square in the app's cream, and "maskable" (Android cuts a circle or
  // a squircle out of it, so the cream fills the square and the mark sits inside the middle four fifths). The phone's
  // opening screen is the same cream (the manifest's background_color), so nothing of either square shows on it.
  await writeFile(path.join(root, "public", "icons", "icon-192.png"), await icon(logo, 192, 0.72, "rounded", CREAM));
  await writeFile(path.join(root, "public", "icons", "icon-512.png"), await icon(logo, 512, 0.72, "rounded", CREAM));
  await writeFile(path.join(root, "public", "icons", "maskable-512.png"), await icon(logo, 512, 0.56, "square", CREAM));
  await writeFile(path.join(root, "public", "icons", "monochrome-512.png"), await silhouette(logo, 512, 0.56));
  // the store apps' icons, light and dark (an iPhone shows the dark one when it is in dark mode: docs/decisions/app-plan.md)
  await mkdir(path.join(root, "assets", "app-icons"), { recursive: true });
  await writeFile(path.join(root, "assets", "app-icons", "light-1024.png"), await icon(logo, 1024, 0.62, "square", CREAM));
  await writeFile(path.join(root, "assets", "app-icons", "dark-1024.png"), await icon(logo, 1024, 0.62, "square", DARK));
  await writeFile(path.join(root, "assets", "app-icons", "android-foreground-432.png"), await icon(logo, 432, 0.56, "none"));

  // the offline page carries its own copy, inside itself, because it can fetch nothing
  const offline = path.join(root, "public", "offline.html");
  const page = await readFile(offline, "utf8");
  const small = (await icon(logo, 128, 1, "none")).toString("base64");
  const withLogo = page.replace(/<!-- logo -->[\s\S]*?<!-- \/logo -->/, `<!-- logo --><img alt="" width="64" height="64" src="data:image/png;base64,${small}"><!-- /logo -->`);
  if (withLogo === page && !page.includes(small)) throw new Error("offline.html has no <!-- logo --> ... <!-- /logo --> to put the logo in");
  await writeFile(offline, withLogo);

  // the name, with the logo as its P
  await wordmark(root, logo, ink);
  console.log("logo, icons and the name written");
}

void main();
