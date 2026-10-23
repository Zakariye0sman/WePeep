// The kinds of short video a person can choose to watch (the owner, 22 October 2026: "you add different genres you
// would like to watch via the onboarding process", "categories such as Local, World, Politics, Business, Science, and
// Sports"). Chosen while setting up and in Settings; in the clips, each chosen one is a feed of its own, a swipe to the
// side from the next (components/clips/clip-feed.tsx). In a file of its own, with nothing of the server's in it, so that the
// parts that run in the browser (the camera, the clips) have the same list.
//
// A clip's genre is chosen by the person who posts it (Post.topicId, a Topic named `genre-<id>`), except Local, which
// is not chosen but found: the clips from the place the watcher calls theirs.

export type Genre = { id: string; label: string; emoji: string };

export const GENRES: readonly Genre[] = [
  { id: "local", label: "Local", emoji: "📍" },
  { id: "world", label: "World", emoji: "🌍" },
  { id: "politics", label: "Politics", emoji: "🏛️" },
  { id: "business", label: "Business", emoji: "💼" },
  { id: "science", label: "Science", emoji: "🔬" },
  { id: "sports", label: "Sports", emoji: "⚽" },
  { id: "technology", label: "Technology", emoji: "💻" },
  { id: "health", label: "Health", emoji: "🩺" },
  { id: "weather", label: "Weather", emoji: "🌦️" },
  { id: "entertainment", label: "Entertainment", emoji: "🎬" },
];

/** The genre a clip is found in rather than given: its place. */
export const LOCAL = "local";

/** The genres a person posting a clip can give it (all but Local, which comes from its place). */
export const POSTABLE_GENRES: readonly Genre[] = GENRES.filter((genre) => genre.id !== LOCAL);

/** A genre's row in the Topic table (the prefix keeps them apart from any other topic). */
export const genreSlug = (id: string) => `genre-${id}`;
export const GENRE_PREFIX = "genre-";

export const isGenre = (id: string | null | undefined): boolean => GENRES.some((genre) => genre.id === id);

// ---------------------------------------------------------------- the clips' feeds, side by side

/** The two feeds every watcher has, before their genres: everything, and the people and places they follow. */
export const FOR_YOU = "foryou";
export const FOLLOWING = "following";

export type Section = { id: string; label: string };

/**
 * The feeds of the clips, in the order a swipe to the side goes through them (and round again, either way): For you,
 * Following, then the genres the watcher chose, in the list's order; all of them for someone who chose none.
 */
export function sectionsFor(chosen: readonly string[]): Section[] {
  const genres = GENRES.filter((genre) => chosen.includes(genre.id));
  return [
    { id: FOR_YOU, label: "For you" },
    { id: FOLLOWING, label: "Following" },
    ...(genres.length ? genres : GENRES).map((genre) => ({ id: genre.id, label: genre.label })),
  ];
}

/** The feed `steps` along from `at` (negative: the other way), going round: the last is next to the first. */
export function sectionAfter(sections: readonly Section[], at: number, steps: number): number {
  const count = sections.length;
  return count === 0 ? 0 : (((at + steps) % count) + count) % count;
}
