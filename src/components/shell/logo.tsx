import { APP_NAME } from "@/lib/site/app";

/** The name's own proportions (public/wordmark.png: the owner's "WePeep", cut to its letters). */
export const NAME_WIDTH = 2869;
export const NAME_HEIGHT = 866;
/** (the same: the logo is the name) */
export const LOGO_WIDTH = NAME_WIDTH;
export const LOGO_HEIGHT = NAME_HEIGHT;
export const WORDMARK_WIDTH = NAME_WIDTH;
export const WORDMARK_HEIGHT = NAME_HEIGHT;

/**
 * The logo: the name, "WePeep", in the owner's lettering, its green alone, with no white or black outline (the owner, 13
 * November 2026), and in the lighter green on the dark look (globals.css, "The logo"). Every picture of it is made by
 * scripts/make-icons.ts. Its height is what `className` gives it, and its width follows. The app's icon is Peeper.
 *
 * (In a file of its own, with nothing of the server's in it, so that parts of the site that run in the browser can show
 * it too.)
 */
export function Logo({ className = "h-7 w-auto" }: { className?: string }) {
  return (
    <span className={`logo ${className}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small picture of this site's own, the same on every page */}
      <img src="/logo.png" alt="" width={LOGO_WIDTH} height={LOGO_HEIGHT} className="logo-on-light" />
      {/* eslint-disable-next-line @next/next/no-img-element -- the same, in the lighter green, for the dark look */}
      <img src="/logo-dark.png" alt="" width={LOGO_WIDTH} height={LOGO_HEIGHT} className="logo-on-dark" />
    </span>
  );
}

/**
 * The name, larger: at the foot of the website and as the app opens. Its height is the font size `className` gives it.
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
