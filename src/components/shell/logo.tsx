import { APP_NAME } from "@/lib/site/app";

/** The logo's own proportions (assets/logo.png, the owner's "We"): it is wider than it is tall. */
export const LOGO_WIDTH = 2119;
export const LOGO_HEIGHT = 1261;
/** The name's own proportions (assets/wordmark.png, the owner's "WePeep"). */
export const WORDMARK_WIDTH = 2875;
export const WORDMARK_HEIGHT = 873;

/**
 * The logo: "We", green with its white and black outline, as the owner drew it for the app's icon (12 November 2026,
 * assets/app-icon-master.jpg). The mark alone, with nothing behind it, so it sits on white and on dark alike; every
 * picture of it is made by scripts/make-icons.ts. Its height is what `className` gives it, and its width follows.
 *
 * (In a file of its own, with nothing of the server's in it, so that parts of the site that run in the browser can show
 * it too.)
 */
export function Logo({ className = "h-7 w-auto" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small picture of this site's own, the same on every page
  return <img src="/logo.png" alt="" aria-hidden="true" width={LOGO_WIDTH} height={LOGO_HEIGHT} className={className} />;
}

/**
 * The name: "WePeep" in the owner's own lettering (assets/wordmark.png), at the foot of the website and as the app
 * opens. Its height is the font size `className` gives it.
 */
export function Wordmark({ className = "text-5xl" }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`} role="img" aria-label={APP_NAME}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small picture of this site's own, the same on every page */}
      <img src="/wordmark.png" alt="" width={WORDMARK_WIDTH} height={WORDMARK_HEIGHT} className="wordmark-picture" />
    </span>
  );
}
