// News: what the newsrooms are reporting, side by side by the lean of the outlet, each report with a Reliability score
// decided by the site's AI and the reasons for it. Open to anyone.
//
// The page is drawn at once from what is kept; the browser then asks for whatever is due (components/news/news-view).
import type { Metadata } from "next";

import { NewsView } from "@/components/news/news-view";
import { newsService } from "@/lib/news";

export const metadata: Metadata = {
  title: "News",
  description: "Headlines side by side by the lean of the outlet, each with a reliability score and the reasons for it.",
};
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function NewsPage({ searchParams }: PageProps<"/news">) {
  const query = await searchParams;
  const initial = await newsService().page(one(query.topic), null, { fetch: false });
  const read = one(query.read);
  const renderedAt = new Date();
  return (
    <NewsView
      // (a topic chosen in the address starts the page afresh on that topic)
      key={initial.topic}
      initial={initial}
      renderedAt={renderedAt.getTime()}
      read={read && /^[0-9a-f]{16}$/.test(read) ? read : null}
      show={one(query.show) === "score" ? "score" : "article"}
    />
  );
}
