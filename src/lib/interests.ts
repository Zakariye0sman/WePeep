// The news topics a person chose (while setting up, and in Settings): the News page shows them first, after its front
// page. They are kept as follows of topics (the Topic and Follow tables, which the closed Debate section used to
// fill), one per topic, so they go wherever a person's follows go: into the copy of their data, and away with their
// account. Following a topic changes nothing else: no feed is made of it.
import { db } from "@/lib/db";
import { CHOOSABLE_TOPICS } from "@/lib/news/topics";

/** A news topic's row in the Topic table (the prefix keeps them apart from any other topic). */
const slugOf = (id: string) => `news-${id}`;
const NEWS = "news-";

/** The topics a person chose, in the News page's own order. */
export async function newsTopicsOf(userId: string): Promise<string[]> {
  const rows = await db.follow.findMany({ where: { followerId: userId, topic: { slug: { startsWith: NEWS } } }, select: { topic: { select: { slug: true } } } });
  const chosen = new Set(rows.map((row) => row.topic?.slug.slice(NEWS.length)));
  return CHOOSABLE_TOPICS.map((topic) => topic.id).filter((id) => chosen.has(id));
}

/** Makes these (and only these) the person's topics. Anything that is not one of the page's topics is ignored. */
export async function setNewsTopics(userId: string, ids: readonly string[]): Promise<void> {
  const wanted = CHOOSABLE_TOPICS.filter((topic) => ids.includes(topic.id));
  await db.$transaction(async (tx) => {
    const rows = [];
    for (const topic of wanted) {
      rows.push(await tx.topic.upsert({ where: { slug: slugOf(topic.id) }, update: {}, create: { slug: slugOf(topic.id), name: topic.label }, select: { id: true } }));
    }
    await tx.follow.deleteMany({ where: { followerId: userId, topic: { slug: { startsWith: NEWS } }, topicId: { notIn: rows.map((row) => row.id) } } });
    for (const row of rows) {
      await tx.follow.upsert({ where: { followerId_topicId: { followerId: userId, topicId: row.id } }, update: {}, create: { followerId: userId, topicId: row.id } });
    }
  });
}
