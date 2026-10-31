// Good news (the owner's spec, 29 October 2026: "Good news section: community helpers, rescues, local wins and
// recoveries"): what reporters tagged #goodnews, the newest first. A reporter says so with the tag; nothing chooses for them.
import type { Metadata } from "next";

import { PostList } from "@/components/posts/post-card";
import { getViewer } from "@/lib/accounts/session";
import { savedAmong } from "@/lib/posts/saves";
import { postsTagged } from "@/lib/search/discovery";

export const metadata: Metadata = { title: "Good news" };
export const dynamic = "force-dynamic";

export default async function GoodNewsPage() {
  const viewer = await getViewer();
  const posts = await postsTagged("goodnews", viewer?.id);
  const saved = await savedAmong(viewer?.id, posts.map((post) => post.id));
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="headline text-3xl">Good news</h1>
      <p className="mt-2 text-ink-soft">Community helpers, rescues, local wins and recoveries. Add #goodnews to a report and it is here.</p>
      <div className="mt-4"><PostList posts={posts} now={new Date()} saved={saved} empty="Nothing yet. Seen something good? Report it with #goodnews." /></div>
    </div>
  );
}
