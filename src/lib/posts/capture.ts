// Where a post's pictures and videos were made, as far as Prosophic can say (the owner's spec, 29 October 2026: "On-scene
// badge: shows when footage was captured near the event location (without exposing exact location)", and "'Uploaded,
// not recorded in app' label"). The app's own camera (components/camera/capture.tsx) knows a picture or video was made
// there and then; and when its maker lets it, the phone works out how far it was from the place the post is about and
// sends only that distance (components/camera/near.ts). A file chosen from the phone could have been made anywhere, at
// any time, by anyone: it says so. Nothing here reads a database, so the phone can use it too.

/** Within this many metres of a report's place, footage (or a witness: lib/posts/corroboration.ts) was "on scene". */
export const ON_SCENE_METRES = 300;
/** The farthest a distance is believed (beyond it, it is not kept: whoever it was, they were not near). */
export const DISTANCE_MAX = 200_000;

export type Position = { latitude: number; longitude: number };

/** How far apart two points on the Earth are, in metres (along its surface). */
export function metresBetween(one: Position, other: Position): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const across = radians(other.latitude - one.latitude);
  const along = radians(other.longitude - one.longitude);
  const half = Math.sin(across / 2) ** 2 + Math.cos(radians(one.latitude)) * Math.cos(radians(other.latitude)) * Math.sin(along / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(half)));
}

/** A distance as people say it, rounded so it tells how near, never where: "400 m", "1.5 km", "12 km". */
export function roughDistance(metres: number): string {
  if (metres < 950) return `${Math.max(100, Math.round(metres / 100) * 100)} m`;
  if (metres < 9_950) return `${(Math.round(metres / 100) / 10).toFixed(1).replace(/\.0$/, "")} km`;
  return `${Math.round(metres / 1000)} km`;
}

export type CaptureFile = { kind: string; capturedInApp: boolean | null; capturedDistance: number | null };
export type Capture = { kind: "on-scene" | "away" | "in-app" | "uploaded"; words: string; why: string };

/**
 * What a post may say about where its pictures and videos were made, or null when it can say nothing (no pictures or
 * videos, or files from before Prosophic kept this). One file chosen from the phone makes the whole post "Uploaded"; "On
 * scene" needs every one recorded in the app within ON_SCENE_METRES of the place.
 */
export function captureLabel(files: readonly CaptureFile[]): Capture | null {
  const footage = files.filter((file) => file.kind === "IMAGE" || file.kind === "VIDEO");
  if (footage.length === 0) return null;
  if (footage.some((file) => file.capturedInApp === false)) {
    return { kind: "uploaded", words: "Uploaded, not recorded in app", why: "It was chosen from a phone or a computer, not recorded with Prosophic's camera, so when and where it was made cannot be told from the app." };
  }
  if (footage.some((file) => file.capturedInApp !== true)) return null;
  const distances = footage.map((file) => file.capturedDistance);
  const known = distances.filter((distance): distance is number => distance !== null);
  if (known.length === distances.length && Math.max(...known) <= ON_SCENE_METRES) {
    return { kind: "on-scene", words: "On scene", why: `Recorded with Prosophic's camera within ${ON_SCENE_METRES} m of the place it is about, as the reporter's phone worked out. Where they stood is not kept.` };
  }
  if (known.some((distance) => distance > ON_SCENE_METRES)) {
    const farthest = roughDistance(Math.max(...known));
    return { kind: "away", words: `Recorded ${farthest} away`, why: `Recorded with Prosophic's camera about ${farthest} from the place it is about, as the reporter's phone worked out. Where they stood is not kept.` };
  }
  return { kind: "in-app", words: "Recorded in app", why: "Recorded with Prosophic's camera. The reporter did not let their phone say how near the place they were." };
}
