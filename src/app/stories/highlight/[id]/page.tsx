// A highlight's stories (lib/stories/index.ts, highlightStories): kept on their author's profile after their day,
// watched as stories are (components/stories/story-viewer.tsx). For anyone signed in who may see the profile (not
// blocked either way).
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { StoryViewer } from "@/components/stories/story-viewer";
import { requireViewer } from "@/lib/accounts/session";
import { highlightStories, highlightsOf } from "@/lib/stories";

export const metadata: Metadata = { title: "Highlight" };
export const dynamic = "force-dynamic";

export default async function HighlightPage({ params }: PageProps<"/stories/highlight/[id]">) {
  const { id } = await params;
  const viewer = await requireViewer(`/stories/highlight/${id}`);
  const found = await highlightStories(viewer.id, id);
  if (!found) notFound();
  const highlights = found.mine ? (await highlightsOf(viewer.id, viewer.id)).map(({ id: one, title }) => ({ id: one, title })) : [];
  return <StoryViewer author={found.author} stories={found.stories} mine={found.mine} next={null} before={null} highlights={highlights} path={`/stories/highlight/${found.id}`} heading={found.title} />;
}
