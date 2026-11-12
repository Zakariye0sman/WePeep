// Where a post's own spot is shown, and how near: the rules alone, with nothing of the server's in them, so that what
// runs in the browser and lib/posts/anonymous.ts can use them too. Why a spot is widened, and the check that decides
// it, are in lib/places/protect.ts.
import type { Position } from "@/lib/places/news-map";

/** A widened spot is shown to about this many metres: the middle of the square of this size it is in. */
export const WIDENED_M = 500;
const METRES_PER_DEGREE = 111_320;

const round = (value: number) => Math.round(value * 1e6) / 1e6;
const across = (latitude: number) => Math.max(0.01, Math.cos((latitude * Math.PI) / 180));

/**
 * A position widened to about WIDENED_M: the middle of the square of that size it falls in. Every position in the square
 * gives the same answer, so several posts from one spot never give it away by where their widened positions fall.
 */
export function widened(position: Position): Position {
  const latitudeStep = WIDENED_M / METRES_PER_DEGREE;
  const latitude = Math.min(89.99, Math.max(-89.99, (Math.floor(position.latitude / latitudeStep) + 0.5) * latitudeStep));
  const longitudeStep = WIDENED_M / (METRES_PER_DEGREE * across(latitude));
  const longitude = Math.min(180, Math.max(-180, (Math.floor(position.longitude / longitudeStep) + 0.5) * longitudeStep));
  return { latitude: round(latitude), longitude: round(longitude) };
}

/** What a post's own spot needs from it (each field as the database has it; one not read counts as not checked). */
export type SpotFields = {
  anonymous?: boolean | null;
  preciseLocationOptIn?: boolean | null;
  preciseLatitude?: number | null;
  preciseLongitude?: number | null;
  preciseLabel?: string | null;
  spotCheckedAt?: Date | null;
  spotWidened?: boolean | null;
};

/** Whether a spot may be shown exactly: shared for the post, checked, and not widened. */
export const exactShown = (post: SpotFields): boolean =>
  !post.anonymous && Boolean(post.preciseLocationOptIn) && typeof post.preciseLatitude === "number" && typeof post.preciseLongitude === "number" && post.spotCheckedAt instanceof Date && post.spotWidened === false;

/**
 * Where a post's own spot is shown to everyone but its reporter: exactly (`exact`, with its words), or widened (no
 * words). Null when none was shared, or the post is anonymous.
 */
export function shownSpot(post: SpotFields): { position: Position; exact: boolean; label: string | null } | null {
  if (post.anonymous || !post.preciseLocationOptIn || typeof post.preciseLatitude !== "number" || typeof post.preciseLongitude !== "number") return null;
  const position = { latitude: post.preciseLatitude, longitude: post.preciseLongitude };
  if (exactShown(post)) return { position, exact: true, label: post.preciseLabel ?? null };
  return { position: widened(position), exact: false, label: null };
}
