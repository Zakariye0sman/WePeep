// The Discover page's map of news. The rules that must hold: a post sits at the centre of its place, and only where its
// reporter chose to share an exact position for that post (and it has been checked: lib/places/protect.ts) is it put
// there instead; replies, removed posts and posts with no position at all are never on it; a place with no position is
// still listed; and the map never opens on nothing while there is news to show. Against a real (temporary) database for
// the first part. (Grouping by zoom, the time and the layers: tests/map-clusters.test.ts, tests/map-view.test.ts.)
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { mapNews, placesOffTheMap } = await import("@/lib/places/map-news");
const { kmBetween, startView } = await import("@/lib/places/news-map");

// (fictional places; the positions are only numbers)
const HARBOUR = { latitude: 44.95, longitude: -93.09 };
const WHERE_SHE_STOOD = { latitude: 44.9712, longitude: -93.2801 };

let reporter: string;
beforeAll(async () => {
  reporter = (await db.user.create({ data: { email: "mapper@example.test", username: "mapper", displayName: "Mara" }, select: { id: true } })).id;
  const nameless = (await db.user.create({ data: { email: "nameless@example.test" }, select: { id: true } })).id;
  const harbour = await db.location.create({ data: { slug: "harbour-row", name: "Harbour Row", ...HARBOUR } });
  const unplaced = await db.location.create({ data: { slug: "quarry-vale", name: "Quarry Vale" } });
  const at = (minutes: number) => new Date(Date.UTC(2026, 9, 8, 12, minutes));
  const post = (data: Record<string, unknown>) => db.post.create({ data: { type: "REPORT", authorId: reporter, body: "What happened.", ...data } as never, select: { id: true } });

  const first = await post({ headline: "Flooding on the quay", locationId: harbour.id, createdAt: at(1) });
  await db.mediaAsset.create({ data: { uploaderId: reporter, postId: first.id, kind: "IMAGE", status: "READY", storageKey: "map/one.jpg", mimeType: "image/jpeg", bytes: 10, sha256: "a" } });
  // she shared exactly where this one was (and it has been checked: lib/places/protect.ts)...
  await post({ headline: "Bridge closed", type: "LOCAL_ISSUE", locationId: harbour.id, preciseLocationOptIn: true, preciseLatitude: WHERE_SHE_STOOD.latitude, preciseLongitude: WHERE_SHE_STOOD.longitude, spotCheckedAt: at(2), createdAt: at(2) });
  // ...and did not share this one, though her device's position was kept beside it
  await post({ headline: "Market reopens", locationId: harbour.id, preciseLocationOptIn: false, preciseLatitude: 44.9, preciseLongitude: -93.3, createdAt: at(3) });
  // a clip whose video the site is still working on: on the map, without a picture yet
  const clip = await post({ type: "FOOTAGE", clip: true, body: "The ferry leaving", locationId: harbour.id, authorId: nameless, createdAt: at(4) });
  await db.mediaAsset.create({ data: { uploaderId: reporter, postId: clip.id, kind: "VIDEO", status: "PROCESSING", storageKey: "map/two.mp4", mimeType: "video/mp4", bytes: 10, sha256: "b" } });
  // never on the map: a reply, a removed post, a post from a place with no position, a post with no place
  await post({ headline: "A reply", type: "DEBATE", parentId: first.id, rootId: first.id, locationId: harbour.id, createdAt: at(5) });
  await post({ headline: "Taken down", locationId: harbour.id, removedAt: at(7), createdAt: at(6) });
  await post({ headline: "From the quarry", locationId: unplaced.id, createdAt: at(8) });
  await post({ headline: "From nowhere said", createdAt: at(9) });
});

describe("what is on the map", () => {
  it("is each post at the centre of its place, newest first, and nothing that was removed, a reply, or has no position", async () => {
    const news = await mapNews();
    expect(news.map((item) => item.title)).toEqual(["The ferry leaving", "Market reopens", "Bridge closed", "Flooding on the quay"]);
    for (const item of news.filter((one) => !one.exact)) expect(item).toMatchObject(HARBOUR);
  });

  it("puts a post where its reporter stood only when they shared that for the post", async () => {
    const news = await mapNews();
    const shared = news.find((item) => item.title === "Bridge closed")!;
    expect(shared).toMatchObject({ exact: true, ...WHERE_SHE_STOOD });
    const kept = news.find((item) => item.title === "Market reopens")!;
    expect(kept).toMatchObject({ exact: false, ...HARBOUR });
    expect(JSON.stringify(news)).not.toContain("44.9,");   // (the position that was not shared is sent to nobody)
  });

  it("says what each post is, who posted it, and shows only a file that is ready", async () => {
    const news = await mapNews();
    expect(news.find((item) => item.title === "Flooding on the quay")).toMatchObject({ kind: "Report", sort: "report", joiner: "from", by: "Mara", place: { slug: "harbour-row", name: "Harbour Row" }, media: { kind: "IMAGE" } });
    expect(news.find((item) => item.title === "Bridge closed")).toMatchObject({ kind: "Local issue", sort: "issue", joiner: "in" });
    expect(news.find((item) => item.title === "The ferry leaving")).toMatchObject({ kind: "Clip", sort: "clip", by: "A reporter", media: null });
  });

  it("is the newest posts only, when there are more than it shows", async () => {
    expect((await mapNews(2)).map((item) => item.title)).toEqual(["The ferry leaving", "Market reopens"]);
  });

  it("lists the places that were reported from and have no position, so that their news can still be found", async () => {
    expect(await placesOffTheMap()).toEqual([{ slug: "quarry-vale", name: "Quarry Vale", posts: 1 }]);
  });
});

describe("where the map starts", () => {
  const far = { latitude: 44.973, longitude: -93.284 };

  it("is on all the news, with every post inside the radius, for someone with no place of their own", () => {
    const start = startView([HARBOUR, far], null)!;
    expect(start.latitude).toBeCloseTo((HARBOUR.latitude + far.latitude) / 2);
    for (const position of [HARBOUR, far]) expect(kmBetween(start, position)).toBeLessThan(start.radiusKm);
    expect(startView([HARBOUR], null)).toMatchObject({ ...HARBOUR, radiusKm: 10 });   // (one place alone: its surroundings)
  });

  it("is on a person's own place, reaching far enough for the nearest news", () => {
    const home = { latitude: 45.5, longitude: -94 };
    const start = startView([HARBOUR, far], home)!;
    expect(start).toMatchObject(home);
    expect(start.radiusKm).toBeGreaterThan(Math.min(kmBetween(home, HARBOUR), kmBetween(home, far)));
    expect(startView([], home)).toMatchObject({ ...home, radiusKm: 25 });
    expect(startView([HARBOUR], HARBOUR)!.radiusKm).toBe(10);
  });

  it("is nowhere when there is nothing to draw a map of", () => {
    expect(startView([], null)).toBeNull();
  });

  it("measures over the ground", () => {
    expect(kmBetween(HARBOUR, HARBOUR)).toBe(0);
    expect(kmBetween({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBeCloseTo(111.19, 1);
  });
});
