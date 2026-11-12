// The daily briefing (lib/posts/briefing.ts): the day's reports from the reader's place and what they follow, verified
// ones first, and what is still developing. Short by design: it ends. Where the briefing email's "All of it, on WePeep"
// opens: since 7 November 2026 (the owner) Home has no button for it, as it is the posts of Home's own feeds and its
// Developing strip again.
import type { Metadata } from "next";
import Link from "next/link";

import { DevelopingEvents } from "@/components/events/developing-events";
import { PostList } from "@/components/posts/post-card";
import { getViewer } from "@/lib/accounts/session";
import { developingEvents } from "@/lib/events";
import { briefingFor } from "@/lib/posts/briefing";
import { savedAmong } from "@/lib/posts/saves";

export const metadata: Metadata = { title: "Daily briefing" };
export const dynamic = "force-dynamic";

export default async function BriefingPage() {
  const viewer = await getViewer();
  const now = new Date();
  const [{ posts, own }, events] = await Promise.all([briefingFor(viewer?.id ?? null, now), developingEvents(now, 4)]);
  const saved = await savedAmong(viewer?.id, posts.map((post) => post.id));
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="headline text-3xl">Daily briefing</h1>
      <p className="mt-2 text-ink-soft">{own ? "The last day from your place and what you follow: verified reports first." : "The last day's verified reports. Follow people and places, or set your place, to make this yours."}</p>
      <div className="mt-4"><DevelopingEvents events={events} now={now} /></div>
      <div className="mt-4"><PostList posts={posts} now={now} saved={saved} empty="Nothing to report from the last day." emptyPeeper="happy" /></div>
      <p className="mt-6 text-center text-sm text-ink-soft">That is all for today. <Link href="/settings#settings-notifications" className="link">Have it told to you each day</Link></p>
    </div>
  );
}
