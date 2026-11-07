// Draws the logo from the owner's artwork: assets/app-icon-master.jpg (the app's icon as they made it, November 2026: a
// green "We" on cream) traced into a drawing, assets/logo.svg, the mark alone, so that every picture of it can be made
// sharp at any size (scripts/make-icons.ts). Run again if the artwork changes, then make the icons:
//   node scripts/trace-logo.mjs && node scripts/make-icons.ts
//
// The artwork is one flat green on plain cream. How solid each pixel is, is how far its colour is from the cream towards
// the green (a soft edge is a blend of the two); the outline is where that is half way, found with marching squares,
// and each outline is then drawn with as few points as stay within half a pixel of it. It also says where the mark sits
// in the artwork's square, which the icons keep (scripts/make-icons.ts MASTER).
import { writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

const SIDE = 2048;
const TOLERANCE = 0.5;
/** The app's green (globals.css --brand): the artwork's, to the eye. */
const GREEN = "#08753a";

const root = process.cwd();
const { data, info } = await sharp(path.join(root, "assets", "app-icon-master.jpg")).removeAlpha().resize(SIDE, SIDE, { kernel: "lanczos3" }).raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const H = info.height;

// the cream: the corners
const corner = (x0, y0) => {
  const sum = [0, 0, 0];
  for (let y = y0; y < y0 + 16; y++) for (let x = x0; x < x0 + 16; x++) for (let c = 0; c < 3; c++) sum[c] += data[(y * W + x) * 3 + c];
  return sum.map((total) => total / 256);
};
const corners = [corner(0, 0), corner(W - 16, 0), corner(0, H - 16), corner(W - 16, H - 16)];
const paper = [0, 1, 2].map((c) => corners.reduce((total, one) => total + one[c], 0) / 4);
// the green: what the pixels furthest from the cream have in common
const far = (at) => Math.hypot(data[at] - paper[0], data[at + 1] - paper[1], data[at + 2] - paper[2]);
let furthest = 0;
for (let at = 0; at < data.length; at += 3) furthest = Math.max(furthest, far(at));
const sum = [0, 0, 0];
let counted = 0;
for (let at = 0; at < data.length; at += 3) {
  if (far(at) > furthest * 0.85) {
    for (let c = 0; c < 3; c++) sum[c] += data[at + c];
    counted += 1;
  }
}
const ink = sum.map((total) => total / counted);
const span = [0, 1, 2].map((c) => ink[c] - paper[c]);
const length = span[0] ** 2 + span[1] ** 2 + span[2] ** 2;
const solid = new Float32Array(W * H);
for (let p = 0; p < W * H; p++) {
  const at = p * 3;
  solid[p] = Math.min(1, Math.max(0, ((data[at] - paper[0]) * span[0] + (data[at + 1] - paper[1]) * span[1] + (data[at + 2] - paper[2]) * span[2]) / length));
}

// marching squares: each crossing named by the cell edge it is on, and joined to the next
const HALF = 0.5;
const value = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : solid[y * W + x]);
const where = new Map();
const crossing = (id, x0, y0, x1, y1) => {
  if (!where.has(id)) {
    const a = value(x0, y0);
    const b = value(x1, y1);
    const t = a === b ? 0.5 : (HALF - a) / (b - a);
    where.set(id, [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
  }
  return id;
};
const joined = new Map();
const join = (a, b) => {
  if (!joined.has(a)) joined.set(a, []);
  if (!joined.has(b)) joined.set(b, []);
  joined.get(a).push(b);
  joined.get(b).push(a);
};
const across = (x, y) => crossing(2 * (y * (W + 1) + x), x, y, x + 1, y);
const down = (x, y) => crossing(2 * (y * (W + 1) + x) + 1, x, y, x, y + 1);
for (let y = -1; y < H; y++) {
  for (let x = -1; x < W; x++) {
    const code = (value(x, y) >= HALF ? 8 : 0) | (value(x + 1, y) >= HALF ? 4 : 0) | (value(x + 1, y + 1) >= HALF ? 2 : 0) | (value(x, y + 1) >= HALF ? 1 : 0);
    if (code === 0 || code === 15) continue;
    const top = () => across(x, y);
    const bottom = () => across(x, y + 1);
    const left = () => down(x, y);
    const right = () => down(x + 1, y);
    if (code === 1 || code === 14) join(left(), bottom());
    else if (code === 2 || code === 13) join(bottom(), right());
    else if (code === 3 || code === 12) join(left(), right());
    else if (code === 4 || code === 11) join(top(), right());
    else if (code === 6 || code === 9) join(top(), bottom());
    else if (code === 7 || code === 8) join(left(), top());
    else {
      // (two corners solid, across from each other: the middle decides which way the outline goes)
      const middle = (value(x, y) + value(x + 1, y) + value(x + 1, y + 1) + value(x, y + 1)) / 4 >= HALF;
      if ((code === 5) === middle) {
        join(left(), top());
        join(bottom(), right());
      } else {
        join(left(), bottom());
        join(top(), right());
      }
    }
  }
}
const done = new Set();
const outlines = [];
for (const start of joined.keys()) {
  if (done.has(start)) continue;
  const points = [];
  let before = null;
  let now = start;
  while (now !== undefined && !done.has(now)) {
    done.add(now);
    points.push(where.get(now));
    const next = joined.get(now).find((id) => id !== before && !done.has(id));
    before = now;
    now = next;
  }
  if (points.length > 8) outlines.push(points);
}

// as few points as stay within TOLERANCE of each outline (Ramer-Douglas-Peucker, the outline cut at its furthest point)
function fewer(points) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const dx = bx - ax;
  const dy = by - ay;
  const span = Math.hypot(dx, dy) || 1;
  let worst = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const off = Math.abs(dy * points[i][0] - dx * points[i][1] + bx * ay - by * ax) / span;
    if (off > worst) {
      worst = off;
      at = i;
    }
  }
  if (worst <= TOLERANCE) return [points[0], points[points.length - 1]];
  return [...fewer(points.slice(0, at + 1)).slice(0, -1), ...fewer(points.slice(at))];
}
const drawn = outlines.map((points) => {
  let away = 0;
  let distance = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]);
    if (d > distance) {
      distance = d;
      away = i;
    }
  }
  return [...fewer(points.slice(0, away + 1)).slice(0, -1), ...fewer([...points.slice(away), points[0]]).slice(0, -1)];
});

// in units where the mark is 1000 wide, from its own corner
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (const points of drawn) {
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
}
const scale = 1000 / (maxX - minX);
const tenth = (n) => Math.round(n * 10) / 10;
const d = drawn
  .map((points) => {
    let x = tenth((points[0][0] - minX) * scale);
    let y = tenth((points[0][1] - minY) * scale);
    let out = `M${x} ${y}`;
    for (const [px, py] of points.slice(1)) {
      // (each step from where the last one, rounded, ended: the rounding never adds up)
      const stepX = tenth((px - minX) * scale - x);
      const stepY = tenth((py - minY) * scale - y);
      out += `l${stepX} ${stepY}`;
      x = tenth(x + stepX);
      y = tenth(y + stepY);
    }
    return `${out}z`;
  })
  .join("");
const height = tenth((maxY - minY) * scale);
await writeFile(path.join(root, "assets", "logo.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${height}"><path fill="${GREEN}" fill-rule="evenodd" d="${d}"/></svg>\n`);
const share = (n) => Math.round(n * 10000) / 10000;
console.log(`assets/logo.svg: ${drawn.length} outlines, ${drawn.reduce((total, points) => total + points.length, 0)} points, 1000 x ${height}`);
console.log(`where it sits in the artwork's square (make-icons.ts MASTER): { left: ${share(minX / W)}, top: ${share(minY / H)}, width: ${share((maxX - minX) / W)} }`);
console.log(`its cream: rgb(${paper.map(Math.round).join(", ")})`);
