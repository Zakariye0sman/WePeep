// What a phone does with the posts it watched (the owner's spec, 29 October 2026: "Correction notifications: if a post
// you watched or shared gets corrected or labeled false, you get notified"), with nothing in it that needs the server.
//
// Who looked at what is never kept on Prosophic's servers (the Privacy Policy says so). So the phone keeps the posts it
// opened or played, for WATCHED_DAYS, and asks the site for every post corrected, disputed or rated false lately: the
// same list for everyone, which tells the site nothing about who asks (/api/corrections). The phone compares the two
// itself (components/posts/watched.ts). People who shared a post (liked, reposted, saved, sent it, said they saw it)
// are told by the site itself, as a notification, since it knows that already (lib/posts/corrections.ts).

/** How long a phone keeps a post it watched, and so how long after watching someone is told it changed. */
export const WATCHED_DAYS = 60;
/** The most posts a phone keeps (the most recently watched). */
export const WATCHED_MOST = 1000;

export type ChangeKind = "corrected" | "disputed" | "false";

/** A post's change, as /api/corrections lists it. `toldYou`: the person asking was told already (or wrote it). */
export type Change = { postId: string; kind: ChangeKind; note: string | null; title: string; at: string; toldYou?: boolean };

/** What a change says, after "A post you watched …". */
export function changeWords(change: Pick<Change, "kind" | "note">): string {
  if (change.kind === "corrected") return change.note ? `was corrected: ${change.note}` : "was corrected";
  return change.kind === "false" ? "was rated false" : "has been disputed";
}

/**
 * The changes this phone should tell of: posts it watched before they changed (watched after, it saw them as they are
 * now), that its person was not told of already, and that it has not told of before (`told`: "postId kind at").
 */
export function changesToTell(changes: readonly Change[], watched: Readonly<Record<string, number>>, told: ReadonlySet<string>): Change[] {
  return changes.filter((change) => {
    const seenAt = watched[change.postId];
    return seenAt !== undefined && seenAt < Date.parse(change.at) && !change.toldYou && !told.has(changeKey(change));
  });
}

export const changeKey = (change: Pick<Change, "postId" | "kind" | "at">): string => `${change.postId} ${change.kind} ${change.at}`;

/** The posts watched, without those watched longer ago than WATCHED_DAYS, and at most WATCHED_MOST (the latest). */
export function keptWatched(watched: Readonly<Record<string, number>>, now: number): Record<string, number> {
  const since = now - WATCHED_DAYS * 86_400_000;
  const kept = Object.entries(watched).filter(([, at]) => typeof at === "number" && at >= since);
  kept.sort((one, other) => other[1] - one[1]);
  return Object.fromEntries(kept.slice(0, WATCHED_MOST));
}
