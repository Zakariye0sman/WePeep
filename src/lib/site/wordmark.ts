// Written by scripts/make-icons.ts (npx tsx scripts/make-icons.ts) from assets/wordmark-source.png: not edited by hand.

/**
 * The name as a picture, the logo as its P: whole (public/wordmark.png), and the same picture in two parts side by
 * side, the logo (public/wordmark-mark.png) and the letters after it (public/wordmark-name.png). `width`, `height`:
 * the whole picture's, in pixels. `split`: where the logo's part ends, as a share of the width. `markMiddle`: the
 * middle of the logo, likewise. `version`: changes whenever the pictures do; it is in their addresses, so that a
 * browser may keep them for good (next.config.ts).
 */
export const WORDMARK = { width: 1200, height: 241, split: 0.1825, markMiddle: 0.0889, version: "6c893c5c" } as const;
