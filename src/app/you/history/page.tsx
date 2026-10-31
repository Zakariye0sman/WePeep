// Watch history (components/posts/watched.tsx): what this phone opened and watched, kept on the phone and nowhere else.
import type { Metadata } from "next";

import { WatchHistory } from "@/components/posts/watched";

export const metadata: Metadata = { title: "Watch history" };

export default function WatchHistoryPage() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl app:sr-only">Watch history</h1>
      <p className="mt-2 text-ink-soft">Kept on this phone only, for 60 days. Prosophic never sees it.</p>
      <WatchHistory />
    </div>
  );
}
