import { APP_NAME } from "@/lib/site/app";

/** The name's own proportions (public/wordmark.png: the owner's "WePeep", cut to its letters). */
export const NAME_WIDTH = 2869;
export const NAME_HEIGHT = 866;
export const WORDMARK_WIDTH = NAME_WIDTH;
export const WORDMARK_HEIGHT = NAME_HEIGHT;

/**
 * The logo, as one drawing (the owner, 13 November 2026: "our logo is also Peeper beside the plain green logo"): Peeper,
 * the app's icon and character, beside the name. Peeper is as tall as the name's capitals, its bar resting on the
 * letters' line (the name's baseline is at BASELINE of its height; its capitals start at CAPS). In the units of
 * Peeper's own drawing (assets/peeper.svg, 218 by 86).
 */
const BASELINE = 0.74;
const CAPS = 0.075;
const NAME_TALL = 86 / (BASELINE - CAPS);
const NAME_WIDE = (NAME_TALL * NAME_WIDTH) / NAME_HEIGHT;
const GAP = 26;
const PEEPER_TOP = CAPS * NAME_TALL;
export const LOGO_WIDTH = Math.round(218 + GAP + NAME_WIDE);
export const LOGO_HEIGHT = Math.round(NAME_TALL);

/**
 * The logo: Peeper and the name, green, with no outline, in the lighter green on the dark look. Peeper is still here,
 * as on the app's icon: the logo is not one of Peeper's appearances (lib/peeper.ts). Its height is what `className`
 * gives it, and its width follows.
 *
 * (In a file of its own, with nothing of the server's in it, so that parts of the site that run in the browser can show
 * it too.)
 */
export function Logo({ className = "h-7 w-auto" }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${LOGO_WIDTH} ${LOGO_HEIGHT}`} className={`logo ${className}`} aria-hidden="true" focusable="false">
      {/* Peeper: two eyes, their pupils up and to the side with a shine, over a rounded bar (assets/peeper.svg; the pupils
          need no clipping: what of them passes the eye's opening lies on its ring, of the same green) */}
      <g transform={`translate(0 ${PEEPER_TOP.toFixed(1)})`} className="logo-peeper">
        <g fill="none" stroke="currentColor" strokeWidth="13">
          <circle cx="69" cy="40" r="33" />
          <circle cx="147" cy="40" r="33" />
        </g>
        <circle cx="82" cy="31" r="16" fill="currentColor" />
        <circle cx="160" cy="31" r="16" fill="currentColor" />
        <circle cx="84" cy="24.6" r="3.2" fill="#ffffff" />
        <circle cx="162" cy="24.6" r="3.2" fill="#ffffff" />
        <rect x="0" y="42" width="218" height="44" rx="22" fill="currentColor" />
      </g>
      {/* the name, beside it */}
      <image href="/logo.png" x={218 + GAP} y="0" width={NAME_WIDE.toFixed(1)} height={NAME_TALL.toFixed(1)} className="logo-on-light" />
      <image href="/logo-dark.png" x={218 + GAP} y="0" width={NAME_WIDE.toFixed(1)} height={NAME_TALL.toFixed(1)} className="logo-on-dark" />
    </svg>
  );
}

/**
 * The name, larger: at the foot of the website and as the app opens (beside Peeper there, already). Its height is the
 * font size `className` gives it.
 */
export function Wordmark({ className = "text-5xl" }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`} role="img" aria-label={APP_NAME}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small picture of this site's own, the same on every page */}
      <img src="/wordmark.png" alt="" width={WORDMARK_WIDTH} height={WORDMARK_HEIGHT} className="wordmark-picture logo-on-light" />
      {/* eslint-disable-next-line @next/next/no-img-element -- the same, in the lighter green, for the dark look */}
      <img src="/wordmark-dark.png" alt="" width={WORDMARK_WIDTH} height={WORDMARK_HEIGHT} className="wordmark-picture logo-on-dark" />
    </span>
  );
}
