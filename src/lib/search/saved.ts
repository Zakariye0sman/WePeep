// Saved searches (the owner's list, 5 November 2026: "Keyword & place alerts + saved searches"): words a person is told
// about. From Search ("Tell me about new posts for this"), and listed in Settings, Notifications, where each can be
// stopped. A new post (not a reply) that the search would find, with every word in its headline or text, is told of
// in the background (SEARCH_JOB), with its words in the notification. One may be kept to their own place.
//
// A place alone is not one of these: following a place, with its alerts on, already tells of every post from it
// (lib/notifications/nearby.ts).
//
// Brakes, as for reports from one's place: SEARCH_ALERTS_PER_DAY at most for each person, one per post however many
// of their searches it matches; nothing from an account made in the last day; never their own; nothing from someone
// they muted or blocked (lib/notifications/index.ts); and, with a place's delay, nothing until its place is shown.
import { db } from "@/lib/db";
import { placeHeld } from "@/lib/posts/anonymous";
import { notify } from "@/lib/notifications";
import { SEARCH_MAX } from "@/lib/search";

/** The background job that tells saved searches of a new post (lib/jobs/handlers.ts). */
export const SEARCH_JOB = "search:alert";
/** How many searches one person may keep, and be told of in a day. */
export const SAVED_SEARCHES_MAX = 10;
export const SEARCH_ALERTS_PER_DAY = 5;
const ACCOUNT_HOURS = 24;
const DAY = 86_400_000;

export class SavedSearchError extends Error {}

/** The words of a search as they are kept: one space between, small letters, as the search reads them (8 at most). */
export function searchWords(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX).toLowerCase().split(" ").filter(Boolean).slice(0, 8).join(" ");
}

/** Whether a post's words are found by a search: every word, anywhere in its headline or text, as Search finds them. */
export function matches(words: string, post: { headline: string | null; body: string }): boolean {
  const text = `${post.headline ?? ""}\n${post.body}`.toLowerCase();
  return words.split(" ").filter(Boolean).every((word) => text.includes(word));
}

/** One's saved searches, the newest first. */
export function savedSearchesOf(userId: string) {
  return db.savedSearch.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { id: true, words: true, location: { select: { name: true } } } });
}

/** Whether these words are a search one has saved (anywhere, or in a place). */
export async function savedSearchFor(userId: string, raw: string): Promise<string | null> {
  const found = await db.savedSearch.findFirst({ where: { userId, words: searchWords(raw) }, select: { id: true } });
  return found?.id ?? null;
}

/** Saves a search, to be told of new posts it finds; `home`: only those from one's own place. */
export async function saveSearch(userId: string, raw: string, home = false): Promise<void> {
  const words = searchWords(raw);
  // (a word of a letter or two is in nearly every post: it would tell of everything)
  if (!words.split(" ").some((word) => word.length >= 3)) throw new SavedSearchError("Give at least one word of three letters or more.");
  // (the word alone finds its tag too: "flood" is in "#flood")
  if (words.startsWith("#")) throw new SavedSearchError("Save the word without the #: it finds the tag too.");
  if (words.startsWith("@")) throw new SavedSearchError("A person is followed from their profile.");
  const [me, kept] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { homeLocationId: true } }),
    db.savedSearch.findMany({ where: { userId }, select: { words: true, locationId: true } }),
  ]);
  const locationId = home ? me?.homeLocationId ?? null : null;
  if (home && !locationId) throw new SavedSearchError("Choose your place in Settings first.");
  if (kept.some((one) => one.words === words && one.locationId === locationId)) return;
  if (kept.length >= SAVED_SEARCHES_MAX) throw new SavedSearchError(`You can keep ${SAVED_SEARCHES_MAX} searches. Stop one in Settings, Notifications, to save another.`);
  await db.savedSearch.create({ data: { userId, words, locationId } });
}

/** Stops a saved search. */
export async function removeSavedSearch(userId: string, id: string): Promise<void> {
  await db.savedSearch.deleteMany({ where: { id, userId } });
}

/** Whether anyone has a saved search: when nobody has, a new post queues nothing. */
export const anySavedSearch = async (): Promise<boolean> => (await db.savedSearch.count()) > 0;

/** Tells the people whose saved searches find this new post. Gives back how many were told. */
export async function tellSearches(postId: string, now = new Date()): Promise<number> {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true, anonymous: true, placeShownAt: true, locationId: true, parentId: true, removedAt: true, headline: true, body: true, author: { select: { createdAt: true } } },
  });
  if (!post || post.removedAt || post.parentId || placeHeld(post, now)) return 0;
  if (now.getTime() - post.author.createdAt.getTime() < ACCOUNT_HOURS * 3_600_000) return 0;
  const searches = await db.savedSearch.findMany({
    where: { userId: { not: post.authorId }, OR: [{ locationId: null }, ...(post.locationId ? [{ locationId: post.locationId }] : [])] },
    orderBy: { createdAt: "asc" },
    select: { userId: true, words: true },
    take: 10_000,
  });
  // (one notification for each person, with the words of the first of their searches that finds it)
  const people = new Map<string, string>();
  for (const one of searches) if (!people.has(one.userId) && matches(one.words, post)) people.set(one.userId, one.words);
  let told = 0;
  for (const [userId, words] of people) {
    const today = await db.notification.count({ where: { userId, kind: "SEARCH_ALERT", createdAt: { gt: new Date(now.getTime() - DAY) } } });
    if (today >= SEARCH_ALERTS_PER_DAY) continue;
    // (an anonymous post says nobody's name)
    if (await notify({ userId, kind: "SEARCH_ALERT", actorId: post.anonymous ? null : post.authorId, postId: post.id, detail: words })) told += 1;
  }
  return told;
}
