// The angles of an event, on one clock (components/events/angle-viewer.tsx). A video starts at the time it was
// recorded: as the app's camera said (MediaAsset.capturedAt, set from the phone's clock when it was posted), or else, for
// a video chosen from a phone, the time its reporter said it happened, or when it was posted, less its length; those
// say "estimated". Earliest first.
import { db } from "@/lib/db";
import type { Angle } from "@/components/events/angle-viewer";
import { ANONYMOUS_NAME, placeShown } from "@/lib/posts/anonymous";

export async function anglesOf(incidentId: string): Promise<Angle[]> {
  const files = await db.mediaAsset.findMany({
    // (as the event's page: no report whose place is still held back; an anonymous one by "Anonymous source")
    where: { kind: "VIDEO", status: "READY", post: { incidentId, removedAt: null, ...placeShown() } },
    select: { id: true, capturedAt: true, durationSeconds: true, post: { select: { id: true, eventAt: true, createdAt: true, anonymous: true, sensitive: true, author: { select: { username: true, displayName: true } } } } },
    take: 40,
  });
  return files
    .flatMap((file): Angle[] => {
      if (!file.post) return [];
      const seconds = file.durationSeconds ?? 0;
      if (seconds <= 0) return [];
      const known = file.capturedAt?.getTime();
      const startsAt = known ?? (file.post.eventAt ?? file.post.createdAt).getTime() - seconds * 1000;
      return [{ id: file.id, postId: file.post.id, sensitive: file.post.sensitive, by: file.post.anonymous ? ANONYMOUS_NAME : file.post.author.displayName || (file.post.author.username ? `@${file.post.author.username}` : "A reporter"), startsAt, seconds, estimated: known === undefined }];
    })
    .sort((one, other) => one.startsAt - other.startsAt);
}
