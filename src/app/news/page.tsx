// News: what the newsrooms are reporting, side by side by the lean of the outlet, each report with a Reliability score
// decided by the site's AI and the reasons for it. Open to anyone.
//
// The page is drawn at once from what is kept; the browser then asks for whatever is due (components/news/news-view).
import type { Metadata } from "next";

import { NewsView } from "@/components/news/news-view";
import { newsTopicsOf } from "@/lib/interests";
import { newsService } from "@/lib/news";
import { getViewer } from "@/lib/session";
import { shareMeta } from "@/lib/share";

export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const READ = /^[0-9a-f]{16}$/;

/** The page's title; and for a story shared from it (?read=<its id>), the story's own title, line and picture. */
export async function generateMetadata({ searchParams }: PageProps<"/news">): Promise<Metadata> {
  const plain: Metadata = { title: "News", description: "Headlines side by side by the lean of the outlet, each with a reliability score and the reasons for it." };
  const query = await searchParams;
  const read = one(query.read);
  if (!read || !READ.test(read)) return plain;
  const page = await newsService().page(one(query.topic), null, { fetch: false }).catch(() => null);
  const story = page ? [...Object.values(page.columns).flat(), ...page.unrated].find((article) => article.id === read) : undefined;
  return story ? shareMeta({ title: story.title, description: story.summary || story.description, picture: story.picture ? `/news/image/${story.id}` : null }) : plain;
}

export default async function NewsPage({ searchParams }: PageProps<"/news">) {
  const query = await searchParams;
  const viewer = await getViewer();
  const [initial, chosen] = await Promise.all([newsService().page(one(query.topic), null, { fetch: false }), viewer ? newsTopicsOf(viewer.id) : []]);
  const read = one(query.read);
  const renderedAt = new Date();
  return (
    <NewsView
      // (a topic chosen in the address starts the page afresh on that topic)
      key={initial.topic}
      initial={initial}
      chosen={chosen}
      renderedAt={renderedAt.getTime()}
      read={read && READ.test(read) ? read : null}
      show={one(query.show) === "score" ? "score" : "article"}
    />
  );
}
