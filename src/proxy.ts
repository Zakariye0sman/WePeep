// What a browser may run and load on each page: its Content-Security-Policy, the second line of defence should anyone ever
// get words of theirs onto a page as code. It is written here, for each page as it is asked for, as the guide to this
// version of Next.js says (docs/01-app/02-guides/content-security-policy.md): a script runs only with this page's own
// mark (the nonce), which Next.js puts on its scripts, app/layout.tsx on the one it draws, and which nobody could guess.
// Only pages come here: the files an upload is served as have a policy of their own (app/media/[id]/route.ts).
import { NextResponse, type NextRequest } from "next/server";

const developing = process.env.NODE_ENV === "development";
/** The map provider in use, if any (lib/places/map-provider.ts): the free map's tiles come through this site. */
const mapbox = process.env.NEXT_PUBLIC_MAPBOX_TOKEN?.trim() ? ["https://*.mapbox.com"] : [];
const google = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY?.trim() ? ["https://*.googleapis.com", "https://*.gstatic.com", "https://*.google.com", "https://*.ggpht.com"] : [];

function policy(nonce: string): string {
  return [
    "default-src 'self'",
    // ('strict-dynamic': what a script with the mark loads may run, as the maps need; `eval` only while developing, for React)
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${developing ? " 'unsafe-eval'" : ""}`,
    // (the style attribute, which React and the maps set)
    "style-src 'self' 'unsafe-inline'",
    ["img-src 'self' data: blob:", ...mapbox, ...google].join(" "),
    ["font-src 'self'", ...google].join(" "),
    ["connect-src 'self' blob: data:", ...mapbox, ...google, ...(developing ? ["ws:"] : [])].join(" "),
    // (what the camera has just recorded, played back before it is sent)
    "media-src 'self' blob:",
    // (this site's service worker, and the map's own)
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    // (a sign-in form leads on to Google or Apple)
    "form-action 'self' https://accounts.google.com https://appleid.apple.com",
    "frame-ancestors 'none'",
    ...((process.env.AUTH_URL ?? "").startsWith("https://") ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const written = policy(nonce);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", written);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", written);
  return response;
}

export const config = {
  matcher: [
    {
      // (not what is not a page: the data, the app's own files, uploads, map tiles, a picture of a story, and the files at
      // the top of the site. A page's address with a dot further along it still comes here)
      source: "/((?!api/|_next/static|_next/image|media/|map/tiles/|news/image/|fonts/|icons/|\\.well-known/|sw\\.js|offline\\.html|[^/]+\\.(?:png|ico|txt|webmanifest|xml)).*)",
      // (a page fetched ahead of time, in case it is opened, runs nothing yet)
      missing: [
        { type: "header" as const, key: "next-router-prefetch" },
        { type: "header" as const, key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
