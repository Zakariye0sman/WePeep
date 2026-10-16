"use client";

// The number of things waiting (unread notifications and messages) on the installed app's icon, where the phone or
// the computer shows one (the owner, 15 October 2026: "the red unread count on the app icon"). Set from each page as it
// is drawn, and by a notification arriving with the app closed (public/sw.js). Nothing in a browser tab.
import { useEffect } from "react";

export function AppBadge({ count }: { count: number }) {
  useEffect(() => {
    if (document.documentElement.dataset.app !== "1" || !("setAppBadge" in navigator)) return;
    (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => undefined);
  }, [count]);
  return null;
}
