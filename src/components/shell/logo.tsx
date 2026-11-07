import { APP_NAME } from "@/lib/site/app";
import { WORDMARK } from "@/lib/site/wordmark";

/** The logo's own proportions (assets/logo.svg): it is wider than it is tall. */
export const LOGO_WIDTH = 1000;
export const LOGO_HEIGHT = 549;

/**
 * The logo: "We", in the app's green, as the owner drew it for the app's icon (November 2026: assets/app-icon-master.jpg,
 * the green "We" on cream, traced into a drawing, assets/logo.svg, by scripts/trace-logo.mjs). The mark alone, with
 * nothing behind it, so it sits on white and on dark alike; every picture of it is made by scripts/make-icons.ts. Its
 * height is what `className` gives it, and its width follows.
 *
 * (In a file of its own, with nothing of the server's in it, so that parts of the site that run in the browser can show
 * it too.)
 */
export function Logo({ className = "h-7 w-auto" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small drawing of this site's own, the same on every page
  return <img src="/logo.svg" alt="" aria-hidden="true" width={LOGO_WIDTH} height={LOGO_HEIGHT} className={className} />;
}

/**
 * The name: the logo's "We", then the rest of it typed in the app's own font (lib/site/wordmark.ts), at the foot of the
 * website and as the app opens. Its size is the font size `className` gives it.
 */
export function Wordmark({ className = "text-5xl" }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`} role="img" aria-label={APP_NAME}>
      <span className="wordmark-logo" />
      <span className="wordmark-letters">{WORDMARK.letters}</span>
    </span>
  );
}
