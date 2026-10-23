import { WORDMARK } from "@/lib/site/wordmark";

/**
 * The logo: a green P that grows like a shoot, in one flat green (the owner's artwork, `assets/logo-source.png`). It
 * is a picture cut out of that artwork with nothing behind it, so it sits on cream and on dark alike; every size of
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
 * The name, as the owner lettered it, with the logo as its P (made by `scripts/make-icons.ts` from
 * `assets/wordmark-source.png`): at the foot of the website. Its address carries the picture's version, so a browser
 * keeps it for good and fetches it again only when it changes (lib/site/wordmark.ts, next.config.ts).
 */
export function Wordmark({ className = "w-52" }: { className?: string }) {
  // (at the foot of the page: fetched when it is nearly in view)
  // eslint-disable-next-line @next/next/no-img-element -- a small picture of this site's own, the same on every page
  return <img src={`/wordmark.png?v=${WORDMARK.version}`} alt="Prosophic" width={WORDMARK.width} height={WORDMARK.height} loading="lazy" decoding="async" className={`${className} h-auto`} />;
}
