// What can be done to a picture before it is posted (the owner, 15 October 2026, from the list of what other apps
// have: "filters, text, stickers and drawing"; components/picture-editor.tsx): words written over it, a drawing, and
// a filter. On a site where pictures are evidence, an edited picture always says so: on its card ("Edited"), under it
// on its post ("Words and a filter were added"), and in the Content Credentials the site signs it with. The picture as
// it was before is not kept: a reporter may draw over a face or a number plate to hide it, and the site keeps no
// unhidden copy (as with faces blurred: lib/media/upload.ts). Shared by the editor (in the browser) and the site (what
// an upload may say was done).

/** The filters, each a colour matrix (below): the same in the editor's preview and in the picture made from it. */
export const FILTERS = [
  { key: "none", label: "None" },
  { key: "vivid", label: "Vivid" },
  { key: "warm", label: "Warm" },
  { key: "cool", label: "Cool" },
  { key: "mono", label: "Mono" },
  { key: "fade", label: "Fade" },
] as const;
export type FilterKey = (typeof FILTERS)[number]["key"];

/** The colours words and drawing can be in: white, black, yellow, the site's green, red, blue. */
export const COLOURS = ["#ffffff", "#111111", "#ffd60a", "#038245", "#e63946", "#4ea8de"] as const;

/** What an edited picture says was done to it, in this order. */
export const EDIT_KINDS = ["text", "drawing", "filter"] as const;
export type EditKind = (typeof EDIT_KINDS)[number];

/** How much may be written and drawn on one picture. */
export const TEXTS_MAX = 10;
export const TEXT_MAX = 120;
export const STROKES_MAX = 60;

/** What an upload says was done to it ("text,drawing"): the kinds known, each once, in order; null for none. */
export function readEdits(raw: unknown): EditKind[] | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const said = raw.split(",").map((part) => part.trim());
  const kinds = EDIT_KINDS.filter((kind) => said.includes(kind));
  return kinds.length ? kinds : null;
}

/** The edits, as the post says them: "Words and a filter were added". */
export function editsSentence(kinds: readonly string[]): string {
  const words = EDIT_KINDS.filter((kind) => kinds.includes(kind)).map((kind) => (kind === "text" ? "Words" : kind === "drawing" ? "a drawing" : "a filter"));
  if (words.length === 0) return "It was edited";
  const listed = words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
  return `${listed.charAt(0).toUpperCase()}${listed.slice(1)} ${words.length === 1 && words[0] !== "Words" ? "was" : "were"} added`;
}

// ---------------------------------------------------------------- the filters' colour matrices
//
// A 4 x 5 matrix, row by row, as an SVG feColorMatrix takes it: each of red, green, blue and alpha made from the four
// (0 to 1) and a constant. The editor shows a filter with the matrix in an SVG filter; the picture is made by applying
// the same matrix to its pixels, so what is seen is what is posted, in every browser.

type Matrix = number[];
const IDENTITY: Matrix = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

/** One matrix after another (b applied to the result of a). */
function then(a: Matrix, b: Matrix): Matrix {
  const out: Matrix = [];
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 5; column += 1) {
      let sum = column === 4 ? b[row * 5 + 4] : 0;
      for (let k = 0; k < 4; k += 1) sum += b[row * 5 + k] * a[k * 5 + column];
      out.push(sum);
    }
  }
  return out;
}

function saturate(s: number): Matrix {
  return [
    0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0, 0,
    0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0, 0,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s, 0, 0,
    0, 0, 0, 1, 0,
  ];
}
function contrast(c: number, lift = 0): Matrix {
  const offset = 0.5 - 0.5 * c + lift;
  return [c, 0, 0, 0, offset, 0, c, 0, 0, offset, 0, 0, c, 0, offset, 0, 0, 0, 1, 0];
}
function tint(red: number, green: number, blue: number): Matrix {
  return [red, 0, 0, 0, 0, 0, green, 0, 0, 0, 0, 0, blue, 0, 0, 0, 0, 0, 1, 0];
}
const GREY: Matrix = [0.2126, 0.7152, 0.0722, 0, 0, 0.2126, 0.7152, 0.0722, 0, 0, 0.2126, 0.7152, 0.0722, 0, 0, 0, 0, 0, 1, 0];

const MATRICES: Record<FilterKey, Matrix> = {
  none: IDENTITY,
  vivid: then(saturate(1.35), contrast(1.08)),
  warm: then(saturate(1.1), tint(1.08, 1.02, 0.88)),
  cool: then(saturate(1.05), tint(0.92, 1, 1.1)),
  mono: then(GREY, contrast(1.1)),
  fade: then(saturate(0.85), contrast(0.86, 0.05)),
};

export function filterMatrix(key: FilterKey): Matrix {
  return MATRICES[key].map((value) => Math.round(value * 10000) / 10000);
}

/** Applies a filter to a picture's pixels (RGBA, 0 to 255), in place. */
export function applyFilter(pixels: Uint8ClampedArray, key: FilterKey): void {
  if (key === "none") return;
  const m = filterMatrix(key);
  for (let at = 0; at < pixels.length; at += 4) {
    const r = pixels[at] / 255, g = pixels[at + 1] / 255, b = pixels[at + 2] / 255, a = pixels[at + 3] / 255;
    pixels[at] = (m[0] * r + m[1] * g + m[2] * b + m[3] * a + m[4]) * 255;
    pixels[at + 1] = (m[5] * r + m[6] * g + m[7] * b + m[8] * a + m[9]) * 255;
    pixels[at + 2] = (m[10] * r + m[11] * g + m[12] * b + m[13] * a + m[14]) * 255;
  }
}
