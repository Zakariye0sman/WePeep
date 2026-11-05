import { APP_NAME } from "@/lib/site/app";
import { WORDMARK } from "@/lib/site/wordmark";

/**
 * The logo: a green P that grows like a shoot, in one flat green (the owner's artwork, `assets/logo-source.png`). It
 * is a picture cut out of that artwork with nothing behind it, so it sits on white and on dark alike; every size of
 * it is made by `scripts/make-icons.ts`. `large`: the bigger picture, for where it is shown big.
 *
 * (In a file of its own, with nothing of the server's in it, so that parts of the site that run in the browser can show
 * it too.)
 */
export function Logo({ className = "h-8 w-8", large = false }: { className?: string; large?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small picture of this site's own, the same on every page
  return <img src={large ? "/logo-512.png" : "/logo.png"} alt="" aria-hidden="true" width={large ? 512 : 192} height={large ? 512 : 192} className={`${className} object-contain`} />;
}

/**
 * The name, typed, with the logo as its last letter (lib/site/wordmark.ts): at the foot of the website. Its size is the
 * font size `className` gives it.
 */
export function Wordmark({ className = "text-5xl" }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`} role="img" aria-label={APP_NAME}>
      <span className="wordmark-letters">{WORDMARK.letters}</span>
      <span className="wordmark-logo" />
    </span>
  );
}
