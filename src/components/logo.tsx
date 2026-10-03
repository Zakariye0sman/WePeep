/**
 * The logo: a green P that grows like a shoot, outlined in black (the owner's artwork, `assets/logo-source.png`). It
 * is a picture cut out of that artwork with nothing behind it, so it sits on cream and on dark alike; every size of
 * it is made by `scripts/make-icons.ts`. `large`: the bigger picture, for where it is shown big.
 *
 * (In a file of its own, with nothing else in it, so that parts of the site that run in the browser can show it too.)
 */
export function Logo({ className = "h-8 w-8", large = false }: { className?: string; large?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small picture of this site's own, the same on every page
  return <img src={large ? "/logo-512.png" : "/logo.png"} alt="" aria-hidden="true" width={large ? 512 : 192} height={large ? 512 : 192} className={`${className} object-contain`} />;
}
