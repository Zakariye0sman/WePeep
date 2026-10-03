// Makes every picture of the logo from one source, `assets/logo-source.png` (the owner's own artwork: a green P that
// grows like a shoot, outlined in black, on cream): the logo on the pages, the browser-tab icon, a phone's home-screen
// icons, the app manifest's icons, and the one inside the offline page. Run again if the artwork changes:
//   npx tsx scripts/make-icons.ts
//
// The artwork arrives on a cream square. The logo is cut out of it first, so that it sits on any page (cream or
// dark) with nothing behind it: the cream goes, including the two openings inside the letter; the black outline keeps
// its soft edge; the greens are kept as they are.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

/** The app's paper (lib/app.ts: APP_BACKGROUND). Icons that need something behind the logo get this. */
const PAPER = { r: 0xf7, g: 0xf2, b: 0xe7 };

/** The logo alone, on nothing: a square picture `size` pixels across, the mark filling `fill` of it. */
async function cutOut(source: string): Promise<{ data: Buffer; side: number }> {
  const { data, info } = await sharp(source).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  // the artwork's own background: what its corners are
  const corner = [0, 1, 2].map((channel) => Math.round((data[channel] + data[(width - 1) * 3 + channel] + data[(height - 1) * width * 3 + channel] + data[(height * width - 1) * 3 + channel]) / 4));
  const out = Buffer.alloc(width * height * 4);
  let left = width, right = 0, top = height, bottom = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 3;
      const [r, g, b] = [data[at], data[at + 1], data[at + 2]];
      // How green it is. The cream and the outline are not (green is about level with red); every green in the mark
      // is, by a wide margin. In between (a handful of soft pixels) it is a share of each.
      const green = Math.min(1, Math.max(0, (g - r - 4) / 12));
      // Not green: black outline seen through some amount of cream. What is not cream is how solid it is.
      const cream = Math.min(1, r / corner[0], g / corner[1], b / corner[2]);
      const alpha = green + (1 - green) * (1 - cream);
      const to = (y * width + x) * 4;
      out[to] = Math.round(r * green);
      out[to + 1] = Math.round(g * green);
      out[to + 2] = Math.round(b * green);
      out[to + 3] = Math.round(alpha * 255);
      if (alpha > 0.5) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  // (the colours above were dimmed by how green they are: undo that where the pixel is partly see-through, so the
  // picture is stored the ordinary way, colour and solidity apart)
  for (let i = 0; i < out.length; i += 4) {
    const alpha = out[i + 3] / 255;
    if (alpha > 0 && alpha < 1) {
      out[i] = Math.min(255, Math.round(out[i] / alpha));
      out[i + 1] = Math.min(255, Math.round(out[i + 1] / alpha));
      out[i + 2] = Math.min(255, Math.round(out[i + 2] / alpha));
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
  return { data: square, side };
}

/** A square icon `size` across with the logo in the middle at `fill` of its width, on paper or on nothing. */
async function icon(logo: Buffer, size: number, fill: number, plate: "none" | "paper" | "rounded"): Promise<Buffer> {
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
  const radius = plate === "rounded" ? Math.round(size * 0.22) : 0;
  const paper = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="rgb(${PAPER.r},${PAPER.g},${PAPER.b})"/></svg>`);
  const made = sharp(paper).composite([{ input: mark, left: offset, top: offset }]);
  // (a phone's home screen shows no see-through: that icon has no fourth channel at all)
  return plate === "paper" ? made.flatten({ background: PAPER }).removeAlpha().png().toBuffer() : made.png().toBuffer();
}

async function main() {
  const root = process.cwd();
  const { data: logo } = await cutOut(path.join(root, "assets", "logo-source.png"));
  await mkdir(path.join(root, "public", "icons"), { recursive: true });

  // the logo on the pages (the bar at the top, the sign-in page), and a larger one for where it is shown big
  await writeFile(path.join(root, "public", "logo.png"), await icon(logo, 192, 1, "none"));
  await writeFile(path.join(root, "public", "logo-512.png"), await icon(logo, 512, 1, "none"));
  // the browser tab (the old drawn icon goes)
  await writeFile(path.join(root, "src", "app", "icon.png"), await icon(logo, 96, 0.96, "none"));
  await rm(path.join(root, "src", "app", "icon.svg"), { force: true });
  // an iPhone's home screen (it rounds the corners itself, and shows no see-through)
  await writeFile(path.join(root, "src", "app", "apple-icon.png"), await icon(logo, 180, 0.7, "paper"));
  // the manifest's icons: on a rounded square of paper, and "maskable" (Android cuts a circle or a squircle out of it,
  // so the paper fills the square and the mark sits inside the middle four fifths)
  await writeFile(path.join(root, "public", "icons", "icon-192.png"), await icon(logo, 192, 0.72, "rounded"));
  await writeFile(path.join(root, "public", "icons", "icon-512.png"), await icon(logo, 512, 0.72, "rounded"));
  await writeFile(path.join(root, "public", "icons", "maskable-512.png"), await icon(logo, 512, 0.56, "paper"));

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
