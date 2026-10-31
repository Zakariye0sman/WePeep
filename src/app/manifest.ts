// The app manifest: what a phone or a computer needs to install Prosophic as an app (its name, icon, colours, and
// that it opens in a window of its own). Served at /manifest.webmanifest and linked from every page.
import type { MetadataRoute } from "next";

import { APP_BACKGROUND, APP_NAME, CAPTURE, SHARE_PARAMS } from "@/lib/site/app";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: APP_NAME,
    short_name: APP_NAME,
    description: "Citizen journalism where reach is earned by evidence. Every claim shows why it is rated the way it is.",
    lang: "en",
    dir: "ltr",
    // (the app opens on Home, not the camera: the owner, 14 October 2026, "it shouldnt be camera first". The camera is
    // the icon in the middle of the tabs, and the "Report" shortcut below.)
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: APP_BACKGROUND,
    theme_color: APP_BACKGROUND,
    categories: ["news", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      // (for a phone that draws its icons in its own colours: Android's themed icons, dark when the phone is dark)
      { src: "/icons/monochrome-512.png", sizes: "512x512", type: "image/png", purpose: "monochrome" },
    ],
    // (a long press on the app's icon)
    shortcuts: [
      { name: "Report something", short_name: "Report", url: CAPTURE, icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Clips", url: "/clips", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Discover", url: "/discover", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
      { name: "Inbox", url: "/inbox", icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }] },
    ],
    // "Share" in another app (a browser, a news app) offers Prosophic: the link opens in a new post about that story
    share_target: { action: "/new", method: "GET", params: SHARE_PARAMS },
  };
}
