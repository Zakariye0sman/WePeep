// Where a post's own spot is shown, and how near (lib/places/protect.ts, lib/places/shown-spot.ts; docs/plans/map.md
// step 1): near a shelter, a clinic or a social facility, or from a spot a reporter keeps posting from, it is shown only
// to about 500 metres; and so is any spot not yet checked. Against a real (temporary) database, with a stand-in for
// OpenStreetMap. People and places are fictional.
import { beforeEach, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { mapNews } = await import("@/lib/places/map-news");
const { hideWhoAndWhere } = await import("@/lib/posts/anonymous");
const { areasAround, checkTheSpot, readOverpass, HOME_POSTS, PROTECTED_RADIUS_M } = await import("@/lib/places/protect");
const { exactShown, shownSpot, widened, WIDENED_M } = await import("@/lib/places/shown-spot");
const { kmBetween } = await import("@/lib/places/news-map");

const DAY = 86_400_000;
const NOW = new Date("2026-11-12T12:00:00Z");
/** A spot in Wexmoor, one about 60 metres west of it (in the same 500-metre square), and one about 2 km away. */
const SPOT = { latitude: 51.4321, longitude: -1.6789 };
const NEAR = { latitude: 51.4321, longitude: -1.6798 };
const FAR = { latitude: 51.45, longitude: -1.6789 };

let made = 0;
async function person(name: string): Promise<string> {
  made += 1;
  return (await db.user.create({ data: { email: `${name}_${made}@example.test`, username: `${name}_${made}`, createdAt: new Date(NOW.getTime() - 60 * DAY) }, select: { id: true } })).id;
}
const report = async (authorId: string, at: { latitude: number; longitude: number }, extra: Record<string, unknown> = {}): Promise<string> => {
  made += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `Footbridge at Wexmoor, report ${made}`, body: `The footbridge at Wexmoor was closed this morning, ${made}.`, place: "Wexmoor", precise: at, ...extra } as never)).id;
};
const spotOf = (id: string) => db.post.findUniqueOrThrow({ where: { id }, select: { spotCheckedAt: true, spotWidened: true, preciseLatitude: true } });
/** OpenStreetMap, standing in: nothing protected anywhere, or these places. Counts how often it is asked. */
function standIn(places: { latitude: number; longitude: number }[] = []) {
  const asked: string[] = [];
  const lookup = async (area: { key: string }) => {
    asked.push(area.key);
    return places.map((place, index) => ({ osmId: `node/${index + 1}`, kind: "clinic" as const, ...place }));
  };
  return { lookup, asked };
}

// (each test with OpenStreetMap as its own stand-in has it: the areas fetched before are forgotten)
beforeEach(async () => {
  await db.protectedArea.deleteMany();
});

describe("a widened spot", () => {
  it("is the middle of the 500-metre square it is in: the same for every spot in it, and never far from it", () => {
    const one = widened(SPOT);
    expect(widened(NEAR)).toEqual(one);
    expect(widened(one)).toEqual(one);   // (widening again changes nothing)
    expect(kmBetween(SPOT, one) * 1000).toBeLessThan(WIDENED_M);
    expect(one).not.toEqual(SPOT);
  });
  it("is what everyone but the reporter is given until the spot is checked, and after, when it was widened", () => {
    const shared = { preciseLocationOptIn: true, preciseLatitude: SPOT.latitude, preciseLongitude: SPOT.longitude, preciseLabel: "Mill Lane, Wexmoor" };
    expect(shownSpot({ ...shared, spotCheckedAt: null, spotWidened: false })).toEqual({ position: widened(SPOT), exact: false, label: null });
    expect(shownSpot({ ...shared, spotCheckedAt: NOW, spotWidened: true })).toEqual({ position: widened(SPOT), exact: false, label: null });
    expect(shownSpot({ ...shared, spotCheckedAt: NOW, spotWidened: false })).toEqual({ position: SPOT, exact: true, label: "Mill Lane, Wexmoor" });
    // (a spot whose check was not read counts as not checked)
    expect(exactShown(shared)).toBe(false);
    expect(shownSpot({ ...shared, anonymous: true, spotCheckedAt: NOW, spotWidened: false })).toBeNull();
  });
});

describe("the areas protected places are fetched by", () => {
  it("are tenth-of-a-degree squares: one for a spot in the middle of one, more for a spot near an edge", () => {
    expect(areasAround({ latitude: 51.45, longitude: -1.65 }, PROTECTED_RADIUS_M).map((area) => area.key)).toEqual(["514:-17"]);
    expect(areasAround({ latitude: 51.4995, longitude: -1.6001 }, PROTECTED_RADIUS_M)).toHaveLength(4);
    expect(areasAround({ latitude: 51.45, longitude: -1.65 }, PROTECTED_RADIUS_M)[0]).toMatchObject({ south: 51.4, north: 51.5, west: -1.7, east: -1.6 });
  });
  it("are read from what OpenStreetMap sends: a node's own position, a building's middle, and what kind of place it is", () => {
    const found = readOverpass({
      elements: [
        { type: "node", id: 1, lat: 51.43, lon: -1.67, tags: { amenity: "social_facility", social_facility: "shelter" } },
        { type: "way", id: 2, center: { lat: 51.44, lon: -1.66 }, tags: { healthcare: "clinic" } },
        { type: "node", id: 3, lat: 51.45, lon: -1.65, tags: { amenity: "social_facility", social_facility: "food_bank" } },
        { type: "node", id: 4, tags: { amenity: "clinic" } },
        "nonsense",
      ],
    });
    expect(found).toEqual([
      { osmId: "node/1", kind: "shelter", latitude: 51.43, longitude: -1.67 },
      { osmId: "way/2", kind: "clinic", latitude: 51.44, longitude: -1.66 },
      { osmId: "node/3", kind: "social", latitude: 51.45, longitude: -1.65 },
    ]);
    expect(readOverpass(null)).toEqual([]);
  });
});

describe("checking a spot", () => {
  it("lets it be shown exactly when nothing protected is near and the reporter does not keep posting from it", async () => {
    const reporter = await person("reporter");
    const id = await report(reporter, SPOT);
    expect((await spotOf(id)).spotCheckedAt).toBeNull();
    await checkTheSpot(id, standIn().lookup, NOW);
    expect(await spotOf(id)).toMatchObject({ spotWidened: false, preciseLatitude: SPOT.latitude });
    expect((await spotOf(id)).spotCheckedAt).toEqual(NOW);
    expect((await mapNews(500, { id })).find((item) => item.id === id)).toMatchObject({ exact: true, latitude: SPOT.latitude, longitude: SPOT.longitude });
  });
  it("shows it widened on the map until it has been checked", async () => {
    const id = await report(await person("reporter"), SPOT);
    const onTheMap = (await mapNews(500, { id })).find((item) => item.id === id);
    expect(onTheMap).toMatchObject({ exact: false, ...widened(SPOT) });
  });
  it("widens it within 200 metres of a shelter, a clinic or a social facility, and keeps the area's list for next time", async () => {
    const reporter = await person("reporter");
    const clinic = standIn([{ latitude: 51.4321, longitude: -1.6770 }]);   // (about 130 metres east)
    const [first, second] = [await report(reporter, SPOT), await report(reporter, FAR)];
    await checkTheSpot(first, clinic.lookup, NOW);
    await checkTheSpot(second, clinic.lookup, NOW);
    expect((await spotOf(first)).spotWidened).toBe(true);
    expect((await spotOf(second)).spotWidened).toBe(false);
    expect(clinic.asked).toEqual(["514:-17"]);   // (one area, fetched once)
    const onTheMap = (await mapNews(500, { id: first })).find((item) => item.id === first);
    expect(onTheMap).toMatchObject({ exact: false, ...widened(SPOT) });
    expect(JSON.stringify(onTheMap)).not.toContain(String(SPOT.longitude));
  });
  it("widens every one of a reporter's posts from one spot once there are three within a month, and not another reporter's", async () => {
    const [reporter, neighbour] = [await person("reporter"), await person("neighbour")];
    const ids = [await report(reporter, SPOT), await report(reporter, NEAR)];
    for (const id of ids) await checkTheSpot(id, standIn().lookup, NOW);
    expect((await Promise.all(ids.map(spotOf))).map((spot) => spot.spotWidened)).toEqual([false, false]);
    const theirs = await report(neighbour, SPOT);
    await checkTheSpot(theirs, standIn().lookup, NOW);
    ids.push(await report(reporter, SPOT));
    expect(ids).toHaveLength(HOME_POSTS);
    await checkTheSpot(ids[2], standIn().lookup, NOW);
    expect((await Promise.all(ids.map(spotOf))).map((spot) => spot.spotWidened)).toEqual([true, true, true]);
    expect((await spotOf(theirs)).spotWidened).toBe(false);
  });
  it("does not count posts from the same spot months apart", async () => {
    const reporter = await person("reporter");
    const ids = [await report(reporter, SPOT), await report(reporter, SPOT), await report(reporter, SPOT)];
    await db.post.update({ where: { id: ids[0] }, data: { createdAt: new Date(Date.now() - 120 * DAY) } });
    await db.post.update({ where: { id: ids[1] }, data: { createdAt: new Date(Date.now() - 60 * DAY) } });
    await checkTheSpot(ids[2], standIn().lookup, NOW);
    expect((await spotOf(ids[2])).spotWidened).toBe(false);
  });
  it("leaves it unchecked, and so widened, when OpenStreetMap cannot be asked", async () => {
    const id = await report(await person("reporter"), SPOT);
    await expect(checkTheSpot(id, async () => { throw new Error("no connection"); }, NOW)).rejects.toThrow(/no connection/);
    expect((await spotOf(id)).spotCheckedAt).toBeNull();
  });
});

describe("what is said about a post", () => {
  it("gives its reporter their spot as they shared it, and everyone else the widened one, without its words", async () => {
    const reporter = await person("reporter");
    const id = await report(reporter, SPOT);
    await db.post.update({ where: { id }, data: { preciseLabel: "Mill Lane, Wexmoor" } });
    const read = () => db.post.findUniqueOrThrow({ where: { id }, select: { authorId: true, anonymous: true, preciseLocationOptIn: true, preciseLatitude: true, preciseLongitude: true, preciseLabel: true, spotCheckedAt: true, spotWidened: true } });
    expect(hideWhoAndWhere(await read(), reporter)).toMatchObject({ preciseLatitude: SPOT.latitude, preciseLabel: "Mill Lane, Wexmoor" });
    expect(hideWhoAndWhere(await read(), null)).toMatchObject({ ...{ preciseLatitude: widened(SPOT).latitude, preciseLongitude: widened(SPOT).longitude }, preciseLabel: null });
    await checkTheSpot(id, standIn().lookup, NOW);
    expect(hideWhoAndWhere(await read(), null)).toMatchObject({ preciseLatitude: SPOT.latitude, preciseLabel: "Mill Lane, Wexmoor" });
  });
});
