// What a link to a page says about itself when it is pasted into another app (a message, a post somewhere else): its
// title, a line, and a picture. Open Graph is read by WhatsApp, iMessage, Facebook, Slack, Discord and the rest; X reads
// its own tags. Without them a shared link is a bare address.
import type { Metadata } from "next";

import { APP_NAME } from "@/lib/site/app";

/** The picture with a link to a page that has none of its own: the app's icon. */
export const SHARE_PICTURE = "/icons/icon-512.png";

/** Where the site is reached: what makes the pictures' addresses whole (from AUTH_URL; this computer otherwise). */
export function siteBase(): URL {
  try {
    return new URL(process.env.AUTH_URL ?? "");
  } catch {
    return new URL("http://localhost:3000");
  }
}

/** A page's title, line and picture, for a link to it. `picture`: an address on this site, or none. */
export function shareMeta({ title, description, picture, large = false }: { title: string; description?: string; picture?: string | null; large?: boolean }): Metadata {
  const images = [picture || SHARE_PICTURE];
  return {
    title,
    description,
    openGraph: { title, description, images, siteName: APP_NAME, type: "website" },
    // (`large`: a wide picture made to be seen whole, as a verified post's card is)
    twitter: { card: large ? "summary_large_image" : "summary", title, description, images },
  };
}
