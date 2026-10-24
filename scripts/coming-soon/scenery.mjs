// The scenery of the coming-soon page (scripts/coming-soon.mjs): a forest at the edge of a meadow, hills behind it,
// the sky over them at night, at dawn and in the morning, and the sun. It is SVG made once when the server starts, the
// same every time (its randomness is seeded). Every layer shares one view box, 1600 by 1000, drawn to cover the
// window from its foot (xMidYMax slice), so that the page's script can tell where on the screen a point of it is: the
// sprout, and the phone it becomes, stand on the meadow at SPROUT. Every shape is drawn clockwise, so that shapes of one
// colour that overlap join into one.

export const VIEW = { width: 1600, height: 1000 };
export const SPROUT = { x: 800, y: 872 };
/** Where the meadow meets the forest, behind the sprout (the forest sways from there). */
export const MEADOW_EDGE = 838;
/** Where the sun stands in the morning. */
export const SUN = { x: 800, y: 520 };

/** A small seeded random number generator (mulberry32): the scenery is the same each time. */
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n = Math.round;

/** A ridge: its height at x, a base line with a few slow waves ([height, length, phase]). */
const ridge = (base, waves) => (x) => base + waves.reduce((sum, [height, length, phase]) => sum + height * Math.sin((x / length) * Math.PI * 2 + phase), 0);

/** The ground under a ridge, down to the foot of the view. */
function ground(height, from = -40, to = VIEW.width + 40, step = 16) {
  let d = `M${from},${VIEW.height}`;
  for (let x = from; x <= to; x += step) d += `L${n(x)},${n(height(x))}`;
  return `${d}L${to},${VIEW.height}Z`;
}

const circle = (x, y, r) => `M${n(x - r)},${n(y)}a${n(r)},${n(r)} 0 1,1 ${n(2 * r)},0a${n(r)},${n(r)} 0 1,1 ${-n(2 * r)},0Z`;
const box = (x0, y0, x1, y1) => `M${n(x0)},${n(y0)}H${n(x1)}V${n(y1)}H${n(x0)}Z`;

/** A fir: three tiers on a short trunk, its foot at (x, y). */
function fir(x, y, h, w) {
  let d = box(x - w * 0.05, y - h * 0.16, x + w * 0.05, y);
  for (const [top, bottom, width] of [[0, 0.42, 0.5], [0.2, 0.66, 0.78], [0.42, 0.88, 1]]) {
    d += `M${n(x)},${n(y - h + top * h)}L${n(x + (width * w) / 2)},${n(y - h + bottom * h)}L${n(x - (width * w) / 2)},${n(y - h + bottom * h)}Z`;
  }
  return d;
}

/** A broadleaf tree: a trunk and a crown of overlapping rounds, its foot at (x, y). */
function broadleaf(x, y, h, w, random) {
  const trunk = w * 0.07;
  let d = box(x - trunk, y - h * 0.5, x + trunk, y);
  const r = w * 0.31;
  for (const [dx, dy, k] of [[0, 0.7, 1], [-0.25, 0.58, 0.8], [0.25, 0.6, 0.84], [-0.11, 0.84, 0.74], [0.14, 0.86, 0.7]]) {
    d += circle(x + dx * w + (random() - 0.5) * w * 0.06, y - dy * h, r * k);
  }
  return d;
}

/** A row of trees standing on `at`, from `from` to `to`. */
function trees(random, { from, to, step: [shortest, longest], height: [lowest, highest], at, firs = 0.5, leave = () => false, taller = () => 1 }) {
  let d = "";
  for (let x = from; x < to; x += shortest + random() * (longest - shortest)) {
    if (leave(x)) continue;
    const h = (lowest + random() * (highest - lowest)) * taller(x);
    d += random() < firs ? fir(x, at(x) + 3, h, h * (0.42 + random() * 0.16)) : broadleaf(x, at(x) + 3, h, h * (0.72 + random() * 0.22), random);
  }
  return d;
}

const layer = (name, body, defs = "") =>
  `<svg class="layer ${name}" viewBox="0 0 ${VIEW.width} ${VIEW.height}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;

const stops = (list) => list.map(([offset, colour, opacity = 1]) => `<stop offset="${offset}" stop-color="${colour}"${opacity === 1 ? "" : ` stop-opacity="${opacity}"`}/>`).join("");
const sky = (id, list, foot = 640) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="${foot}" gradientUnits="userSpaceOnUse">${stops(list)}</linearGradient>`;
/** A colour that darkens from `top` to `foot` (the light comes from above). */
const tint = (id, top, foot, light, dark) => `<linearGradient id="${id}" x1="0" y1="${top}" x2="0" y2="${foot}" gradientUnits="userSpaceOnUse">${stops([[0, light], [1, dark]])}</linearGradient>`;
const glow = (id, list) => `<radialGradient id="${id}">${stops(list)}</radialGradient>`;

/** The sky: night (always there, under the others), dawn, morning, the stars, the sun and its first, warmer light. */
export function skyLayers() {
  const random = seeded(11);
  let stars = "";
  for (let i = 0; i < 90; i += 1) stars += circle(random() * VIEW.width, random() * 470, 0.6 + random() * 1.3);
  const sun = `<circle cx="${SUN.x}" cy="${SUN.y}" r="560" fill="url(#g-glow)"/><circle cx="${SUN.x}" cy="${SUN.y}" r="44" fill="#fff8e2"/>`;
  return [
    layer("night", `<rect width="${VIEW.width}" height="${VIEW.height}" fill="url(#g-night)"/>`, sky("g-night", [[0, "#050a17"], [0.6, "#0c172e"], [1, "#1e2d4a"]], 700)),
    layer("dawn", `<rect width="${VIEW.width}" height="${VIEW.height}" fill="url(#g-dawn)"/>`, sky("g-dawn", [[0, "#101a36"], [0.38, "#33305a"], [0.58, "#7c4762"], [0.76, "#d9774a"], [0.9, "#f4b25a"], [1, "#fbd27a"]])),
    layer("morning", `<rect width="${VIEW.width}" height="${VIEW.height}" fill="url(#g-morning)"/>`, sky("g-morning", [[0, "#b8d5d8"], [0.45, "#dfe9db"], [0.78, "#f6efda"], [1, "#fbe6bb"]])),
    layer("stars", `<path fill="#e6ecfb" d="${stars}"/>`),
    layer("sun", sun, glow("g-glow", [[0, "#fff4d2", 0.95], [0.16, "#ffe29a", 0.72], [0.5, "#ffd27a", 0.22], [1, "#ffd27a", 0]])),
    layer("sun-warm", `<circle cx="${SUN.x}" cy="${SUN.y + 20}" r="640" fill="url(#g-warm)"/><circle cx="${SUN.x}" cy="${SUN.y}" r="50" fill="#ffd08c"/>`, glow("g-warm", [[0, "#ffb25a", 0.85], [0.3, "#ff7d3e", 0.38], [1, "#ff6a3a", 0]])),
  ].join("\n");
}

/** The land, back to front: far hills, mist, nearer hills, the sun's rays, the forest, mist, the meadow, the trees nearest. */
export function landLayers() {
  const random = seeded(23);
  const far = ridge(606, [[14, 900, 0.4], [7, 310, 1.9], [3, 120, 0.2]]);
  const middle = ridge(664, [[20, 1100, 2.2], [9, 380, 0.7], [4, 150, 1.3]]);
  const edge = ridge(MEADOW_EDGE, [[6, 1300, 0.9], [3, 420, 2.1]]);
  const clearing = (x) => x > 690 && x < 910;
  // (the forest grows taller towards the sides of the view)
  const sides = (x) => 0.8 + Math.min(1, Math.abs(x - SPROUT.x) / 800) * 0.75;

  const farTrees = trees(random, { from: -40, to: 1640, step: [9, 16], height: [10, 26], at: far, firs: 0.8 });
  const middleTrees = trees(random, { from: -30, to: 1630, step: [12, 22], height: [26, 62], at: middle, firs: 0.55 });
  const forestBack = trees(random, { from: -40, to: 1640, step: [20, 34], height: [90, 170], at: (x) => edge(x) - 10, firs: 0.5, leave: (x) => x > 720 && x < 880, taller: sides });
  const forestFront = trees(random, { from: -60, to: 1660, step: [24, 42], height: [120, 230], at: edge, firs: 0.45, leave: clearing, taller: sides });
  let undergrowth = "";
  for (let x = -40; x < 1640; x += 10 + random() * 12) {
    if (x > 705 && x < 895) continue;
    const r = 9 + random() * 17;
    undergrowth += circle(x, edge(x) - r * 0.35, r);
  }
  const nearest =
    broadleaf(60, 1004, 700, 560, random) + fir(250, 1004, 640, 250) + broadleaf(-90, 1004, 620, 470, random) +
    broadleaf(1540, 1004, 690, 560, random) + fir(1350, 1004, 600, 240) + broadleaf(1690, 1004, 640, 470, random);

  // (rays from the sun: sideways and down through the trees, none straight up, which would look like a badge)
  const fan = (count, from, to, [narrowest, widest]) => {
    let d = "";
    for (let i = 0; i < count; i += 1) {
      const angle = ((from + ((to - from) * (i + 0.5)) / count + (random() - 0.5) * ((to - from) / count) * 0.8) * Math.PI) / 180;
      const spread = narrowest + random() * (widest - narrowest);
      const reach = 900 + random() * 500;
      const a = [SUN.x + Math.cos(angle - spread) * reach, SUN.y + Math.sin(angle - spread) * reach];
      const b = [SUN.x + Math.cos(angle + spread) * reach, SUN.y + Math.sin(angle + spread) * reach];
      d += `M${SUN.x},${SUN.y}L${n(a[0])},${n(a[1])}L${n(b[0])},${n(b[1])}Z`;
    }
    return d;
  };
  const rays = fan(22, -38, 218, [0.01, 0.035]);
  const shafts = fan(9, 32, 148, [0.025, 0.06]);

  let white = "";
  let yellow = "";
  for (let i = 0; i < 70; i += 1) {
    const x = random() * VIEW.width;
    const y = edge(x) + 22 + random() * (VIEW.height - edge(x) - 30);
    if (Math.abs(x - SPROUT.x) < 190 && y < SPROUT.y + 12) continue;   // (none under the phone)
    const dot = circle(x, y, 1.4 + random() * 2.2 * ((y - 820) / 180));
    if (random() < 0.55) white += dot;
    else yellow += dot;
  }

  const mist = (id, bands) => layer(`mist ${id}`, bands.map(([x, y, rx, ry, opacity]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#g-${id})" opacity="${opacity}"/>`).join(""), glow(`g-${id}`, [[0, "#fffaf0", 0.9], [0.55, "#fffaf0", 0.35], [1, "#fffaf0", 0]]));
  return [
    layer("far", `<path fill="#a7c4b1" d="${ground(far)}${farTrees}"/>`),
    mist("mist-far", [[800, 620, 1050, 52, 1], [260, 650, 620, 34, 0.8], [1350, 640, 560, 30, 0.8]]),
    layer("middle", `<path fill="#79a982" d="${ground(middle)}${middleTrees}"/>`),
    layer("rays", `<path fill="url(#g-ray)" d="${rays}"/>`, `<radialGradient id="g-ray" cx="${SUN.x}" cy="${SUN.y}" r="1200" gradientUnits="userSpaceOnUse">${stops([[0, "#fff1c4", 0.9], [0.35, "#ffe7a8", 0.4], [1, "#ffe7a8", 0]])}</radialGradient>`),
    `<div class="gust soft">${layer(
      "forest sway",
      `<path fill="url(#g-forest-back)" d="${forestBack}"/><path fill="url(#g-forest)" d="${forestFront}${undergrowth}"/>`,
      `${tint("g-forest-back", 560, MEADOW_EDGE, "#5f9d6a", "#467f53")}${tint("g-forest", 600, MEADOW_EDGE, "#4b8b59", "#2f663e")}`,
    )}</div>`,
    layer("shafts", `<path fill="url(#g-shaft)" d="${shafts}"/>`, `<radialGradient id="g-shaft" cx="${SUN.x}" cy="${SUN.y}" r="900" gradientUnits="userSpaceOnUse">${stops([[0, "#fff4d0", 0.7], [0.5, "#fff0c0", 0.25], [1, "#fff0c0", 0]])}</radialGradient>`),
    mist("mist-near", [[800, 846, 900, 34, 1], [200, 860, 520, 26, 0.7], [1420, 856, 520, 24, 0.7]]),
    layer(
      "meadow",
      `<path fill="url(#g-meadow)" d="${ground(edge)}"/><ellipse cx="${SPROUT.x}" cy="${SPROUT.y + 6}" rx="520" ry="70" fill="url(#g-sunlit)"/><path fill="#fffaf0" d="${white}"/><path fill="#f3cf55" d="${yellow}"/>`,
      `<linearGradient id="g-meadow" x1="0" y1="${MEADOW_EDGE - 10}" x2="0" y2="${VIEW.height}" gradientUnits="userSpaceOnUse">${stops([[0, "#b4d36f"], [0.4, "#93c35c"], [1, "#69a248"]])}</linearGradient>${glow("g-sunlit", [[0, "#f4f6b8", 0.75], [1, "#f4f6b8", 0]])}`,
    ),
    `<div class="gust">${layer("near sway", `<path fill="url(#g-near)" d="${nearest}"/>`, tint("g-near", 280, VIEW.height, "#3c7b4d", "#214a33"))}</div>`,
  ].join("\n");
}

/** The grass nearest the eye, in three bunches that sway on their own, and the tufts around the phone's foot. */
export function foreLayers() {
  const random = seeded(37);
  const blade = (x, y, h, w) => {
    const bend = (random() - 0.35) * h * 0.35;
    return `M${n(x)},${n(y)}q${n(bend * 0.4)},${-n(h * 0.6)} ${n(bend)},${-n(h)}q${-n(bend * 0.3)},${n(h * 0.55)} ${n(w - bend)},${n(h)}Z`;
  };
  const bunches = ["", "", ""];
  for (let x = -30; x < VIEW.width + 30; x += 3 + random() * 4) {
    bunches[Math.floor(random() * 3)] += blade(x, 1004, 22 + random() * 46 * (1 + Math.abs(x - 800) / 900), 3 + random() * 3);
  }
  let tufts = "";
  for (let x = SPROUT.x - 210; x < SPROUT.x + 210; x += 2 + random() * 5) {
    const beside = Math.abs(x - SPROUT.x) > 165;
    tufts += blade(x, SPROUT.y + 2 + random() * 5, (beside ? 10 : 5) + random() * (beside ? 18 : 9), 2 + random() * 2);
  }
  return [
    `<div class="gust strong">`,
    layer("grass g1", `<path fill="#5c9a3e" d="${bunches[0]}"/>`),
    layer("grass g2", `<path fill="#77ae4a" d="${bunches[1]}"/>`),
    layer("grass g3", `<path fill="#4b8936" d="${bunches[2]}"/>`),
    layer("tufts", `<path fill="#6fa845" d="${tufts}"/>`),
    `</div>`,
  ].join("\n");
}
