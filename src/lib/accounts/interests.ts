// The genres of short video a person chose to watch (while setting up, and in Settings; lib/clips/genres.ts): each is a
// feed of its own in the clips. They are kept as follows of topics (the Topic and Follow tables), one per genre, so
// they go wherever a person's follows go: into the copy of their data, and away with their account. (Until 22 October
// 2026 these were the News page's topics; that page is gone.)
import { db } from "@/lib/db";
import { GENRES, GENRE_PREFIX, LOCAL, genreSlug } from "@/lib/clips/genres";

/** The genres a person chose, in the list's own order. */
export async function genresOf(userId: string): Promise<string[]> {
  const rows = await db.follow.findMany({ where: { followerId: userId, topic: { slug: { startsWith: GENRE_PREFIX } } }, select: { topic: { select: { slug: true } } } });
  const chosen = new Set(rows.map((row) => row.topic?.slug.slice(GENRE_PREFIX.length)));
  return GENRES.map((genre) => genre.id).filter((id) => chosen.has(id));
}

/** Makes these (and only these) the person's genres. Anything that is not one of the list's is ignored. */
export async function setGenres(userId: string, ids: readonly string[]): Promise<void> {
  const wanted = GENRES.filter((genre) => ids.includes(genre.id));
  await db.$transaction(async (tx) => {
    const rows = [];
    for (const genre of wanted) {
      rows.push(await tx.topic.upsert({ where: { slug: genreSlug(genre.id) }, update: {}, create: { slug: genreSlug(genre.id), name: genre.label }, select: { id: true } }));
    }
    await tx.follow.deleteMany({ where: { followerId: userId, topic: { slug: { startsWith: GENRE_PREFIX } }, topicId: { notIn: rows.map((row) => row.id) } } });
    for (const row of rows) {
      await tx.follow.upsert({ where: { followerId_topicId: { followerId: userId, topicId: row.id } }, update: {}, create: { followerId: userId, topicId: row.id } });
    }
  });
}

/** The Topic row of a genre a clip is given (made the first time one is), or null for no genre or Local. */
export async function genreTopicId(id: string | null | undefined): Promise<string | null> {
  const genre = GENRES.find((one) => one.id === id && one.id !== LOCAL);
  if (!genre) return null;
  return (await db.topic.upsert({ where: { slug: genreSlug(genre.id) }, update: {}, create: { slug: genreSlug(genre.id), name: genre.label }, select: { id: true } })).id;
}
