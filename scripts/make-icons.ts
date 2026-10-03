// Makes the app's icons from the logo (the P mark: components/site-header.tsx), for the browser tab, a phone's home
// screen and the app manifest (src/app/manifest.ts). Run again if the mark or the brand colour changes:
//   npx tsx scripts/make-icons.ts
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

const BRAND = "#0e6b4a";
const ON_BRAND = "#ffffff";
const MARK = "M22 14 H58 C73 14 84 26 84 41 C84 56 73 68 58 68 H44 V80 L22 90 Z M44 32 V50 H57 C62 50 66 46 66 41 C66 36 62 32 57 32 Z";

/** The mark on the brand colour. `rounded`: with the logo's own rounded corners on a clear background. Otherwise the
 *  colour fills the whole square (the phone cuts its own shape out of it) and the mark is drawn at `scale`. */
function logo({ rounded, scale = 1 }: { rounded: boolean; scale?: number }): string {
  const mark = `<path fill="${ON_BRAND}" fill-rule="evenodd" transform="translate(53 52) scale(${scale}) translate(-53 -52)" d="${MARK}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -2 108 108"><rect x="-1" y="-2" width="108" height="108"${rounded ? ' rx="24"' : ""} fill="${BRAND}"/>${mark}</svg>`;
}

const png = (svg: string, size: number) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toBuffer();

async function main() {
  const root = process.cwd();
  await mkdir(path.join(root, "public", "icons"), { recursive: true });
  // the browser tab
  await writeFile(path.join(root, "src", "app", "icon.svg"), `${logo({ rounded: true })}\n`);
  // an iPhone's home screen (it rounds the corners itself, and shows no transparency)
  await writeFile(path.join(root, "src", "app", "apple-icon.png"), await png(logo({ rounded: false }), 180));
  // the manifest's icons: as drawn, and "maskable" (Android cuts a circle or a squircle out of it, so the mark sits
  // inside the middle four fifths)
  await writeFile(path.join(root, "public", "icons", "icon-192.png"), await png(logo({ rounded: true }), 192));
  await writeFile(path.join(root, "public", "icons", "icon-512.png"), await png(logo({ rounded: true }), 512));
  await writeFile(path.join(root, "public", "icons", "maskable-512.png"), await png(logo({ rounded: false, scale: 0.78 }), 512));
  console.log("icons written");
}

void main();
