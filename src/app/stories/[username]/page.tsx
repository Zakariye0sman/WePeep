// One person's stories (components/stories/story-viewer.tsx; lib/stories/index.ts), for someone who may see them: their author, or
// someone who follows them. `me`: one's own. After the last, the next person in the Inbox's row, and before the first,
// the one before. A person with no stories up (or ones this person may not see) is not found here; one's own, when
// there are none, is the way to add one.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { StoryViewer } from "@/components/stories/story-viewer";
import { requireViewer } from "@/lib/accounts/session";
import { highlightsOf, storiesOf, storyRow } from "@/lib/stories";

export const metadata: Metadata = { title: "Stories" };
export const dynamic = "force-dynamic";

export default async function StoriesPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const viewer = await requireViewer(`/stories/${username}`);
  const own = username === "me" || username.toLowerCase() === viewer.username?.toLowerCase();
  const found = viewer.username ? await storiesOf(viewer.id, own ? viewer.username : username) : null;
  if (!found) {
    if (own) redirect("/capture?story=1");
    notFound();
  }
  // (the row's order: one's own first, then the people the Inbox shows)
  const row = await storyRow(viewer.id);
  const order = [...(row.mine ? [viewer.username!] : []), ...row.people.map((person) => person.username)];
  const at = order.indexOf(found.author.username);
  // (one's own: the highlights a story can be kept in)
  const highlights = found.mine ? (await highlightsOf(viewer.id, viewer.id)).map(({ id, title }) => ({ id, title })) : [];
  return <StoryViewer author={found.author} stories={found.stories} mine={found.mine} next={at >= 0 ? order[at + 1] ?? null : null} before={at > 0 ? order[at - 1] : null} highlights={highlights} />;
}
