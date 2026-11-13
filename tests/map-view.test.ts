// What the Discover map shows for one view of it (lib/places/map-view.ts, app/api/map/route.ts; docs/plans/map.md
// steps 2 and 3): the posts in view, by the time and the layers chosen, grouped for the zoom; the events in view; an
// event's own map. Against a real (temporary) database. People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { mapView, readBox, MAP_VIEW_MAX } = await import("@/lib/places/map-view");
const { forgetMapStories, placeNamed } = await import("@/lib/places/map-stories");
const { ALL_LAYERS } = await import("@/lib/places/map-layers");
const { widened } = await import("@/lib/places/shown-spot");
const { GET } = await import("@/app/api/map/route");

const DAY = 86_400_000;
const NOW = new Date();
const WEXMOOR = { latitude: 51.4321, longitude: -1.6789 };
const BOX = { west: -1.8, south: 51.3, east: -1.5, north: 51.6 };
const ELSEWHERE = { west: 10, south: 40, east: 11, north: 41 };

let made = 0;
async function person(name: string): Promise<string> {
  made += 1;
  return (await db.user.create({ data: { email: `${name}_${made}@example.test`, username: `${name}_${made}`, createdAt: new Date(NOW.getTime() - 60 * DAY) }, select: { id: true } })).id;
}
/** A post in Wexmoor, whose place is on the map. */
async function post(authorId: string, extra: Record<string, unknown> = {}): Promise<string> {
  made += 1;
  const { id } = await createPost(authorId, { type: "REPORT", headline: `Footbridge at Wexmoor, report ${made}`, body: `The footbridge at Wexmoor was closed this morning, ${made}.`, place: "Wexmoor", ...extra } as never);
  await db.location.updateMany({ where: { name: "Wexmoor" }, data: { latitude: WEXMOOR.latitude, longitude: WEXMOOR.longitude } });
  return id;
}
const view = (extra: Partial<Parameters<typeof mapView>[0]> = {}) => mapView({ box: BOX, zoom: 12, time: "all", layers: ALL_LAYERS, now: new Date(), ...extra });
const ids = (got: Awaited<ReturnType<typeof mapView>>) => got.marks.flatMap((mark) => mark.news.map((one) => one.id));

describe("a view of the map", () => {
  it("has the posts in its box, at their place, and none from elsewhere, nor replies, nor what was taken down", async () => {
    const reporter = await person("reporter");
    const [shown, gone] = [await post(reporter), await post(reporter)];
    const answer = await createPost(reporter, { type: "DEBATE", body: "Is it open again yet?", parentId: shown } as never);
    await db.post.update({ where: { id: gone }, data: { removedAt: new Date() } });
    const got = await view();
    expect(ids(got)).toContain(shown);
    expect(ids(got)).not.toContain(gone);
    expect(ids(got)).not.toContain(answer.id);
    expect(got.marks.find((mark) => mark.news.some((one) => one.id === shown))).toMatchObject(WEXMOOR);
    expect(ids(await view({ box: ELSEWHERE }))).toEqual([]);
  });
  it("has only the time chosen", async () => {
    const reporter = await person("reporter");
    const old = await post(reporter);
    await db.post.update({ where: { id: old }, data: { createdAt: new Date(Date.now() - 3 * DAY) } });
    const fresh = await post(reporter);
    expect(ids(await view({ time: "day" }))).toContain(fresh);
    expect(ids(await view({ time: "day" }))).not.toContain(old);
    expect(ids(await view({ time: "week" }))).toContain(old);
  });
  it("has only the layers chosen, and leaves out what nobody has checked when asked to", async () => {
    const reporter = await person("reporter");
    const issue = await post(reporter, { type: "LOCAL_ISSUE" });
    const report = await post(reporter);
    const checked = await post(reporter);
    await db.post.update({ where: { id: checked }, data: { status: "VERIFIED" } });
    const issues = ids(await view({ layers: ["issues"] }));
    expect(issues).toContain(issue);
    expect(issues).not.toContain(report);
    const sure = await view({ hideUnverified: true });
    expect(ids(sure)).toContain(checked);
    expect(ids(sure)).not.toContain(report);
    expect(sure.verified).toBe(sure.total);
    const all = await view();
    expect(all.total).toBeGreaterThanOrEqual(3);
    expect(all.list[0].layer).toBe("reports");   // (reports above local issues)
  });
  it("puts a spot not yet checked where it is shown, widened, and is not to be asked where it really is with a small box", async () => {
    const reporter = await person("reporter");
    const spot = { latitude: 51.4402, longitude: -1.6611 };
    const id = await post(reporter, { precise: spot });
    const tiny = { west: spot.longitude - 0.0001, south: spot.latitude - 0.0001, east: spot.longitude + 0.0001, north: spot.latitude + 0.0001 };
    expect(ids(await view({ box: tiny, zoom: 18 }))).not.toContain(id);
    const wide = widened(spot);
    const atWide = { west: wide.longitude - 0.0001, south: wide.latitude - 0.0001, east: wide.longitude + 0.0001, north: wide.latitude + 0.0001 };
    const got = await view({ box: atWide, zoom: 18 });
    expect(ids(got)).toContain(id);
    expect(JSON.stringify(got)).not.toContain(String(spot.longitude));
  });
  it("has the events in view, with how many reports each has, and whether each is still developing", async () => {
    const reporter = await person("reporter");
    const first = await post(reporter);
    const event = await db.incident.create({ data: { title: "Wexmoor footbridge closure", latitude: WEXMOOR.latitude, longitude: WEXMOOR.longitude, posts: { connect: [{ id: first }] } } });
    const got = await view();
    expect(got.events.find((one) => one.id === event.id)).toMatchObject({ title: "Wexmoor footbridge closure", reports: 1, developing: true, ...WEXMOOR });
    expect(got.events.find((one) => one.id === event.id)!.lastAt).toBeGreaterThan(Date.now() - DAY);
    await db.post.update({ where: { id: first }, data: { createdAt: new Date(Date.now() - 5 * 3_600_000) } });
    expect((await view()).events.find((one) => one.id === event.id)).toMatchObject({ developing: false });
    expect((await view({ layers: ["reports"] })).events).toEqual([]);
  });

  it("shows at each zoom what the owner's map spec says: the heat far out, groups for a city, each post closer in", async () => {
    const reporter = await person("reporter");
    const report = await post(reporter);
    const asked = await post(reporter, { type: "LOCAL_ISSUE", asking: true, headline: "Anyone near the Wexmoor footbridge?", body: "What is happening there?" });
    const soon = new Date(Date.now() + DAY);
    const gathering = await post(reporter, { event: { startsAt: soon, endsAt: new Date(soon.getTime() + 3_600_000), place: "Wexmoor green" } });
    // (one that is over: announced before it happened, as every gathering is)
    const over = await post(reporter, { event: { startsAt: soon, place: "Wexmoor green" } });
    await db.event.update({ where: { postId: over }, data: { startsAt: new Date(Date.now() - 2 * DAY), endsAt: new Date(Date.now() - DAY) } });
    const at = async (zoom: number) => view({ zoom });
    // a region: no marks, only the heat (and the list and its counts, of everything in view)
    const region = await at(5);
    expect(region.band).toBe("region");
    expect(region.marks).toEqual([]);
    expect(region.heat.length).toBeGreaterThan(0);
    expect(region.list.map((one) => one.id)).toContain(report);
    // a city: groups, never the requests or the gatherings
    const city = await at(10);
    expect(city.band).toBe("city");
    expect(ids(city)).toContain(report);
    expect(ids(city)).not.toContain(gathering);
    expect(city.requests).toEqual([]);
    // a neighbourhood: each report, and the requests as their areas (not marks)
    const near = await at(14);
    expect(near.band).toBe("neighbourhood");
    expect(ids(near)).not.toContain(asked);
    expect(near.requests.map((one) => one.id)).toContain(asked);
    expect(ids(near)).not.toContain(gathering);
    // a street: the gatherings too, the upcoming ones only
    const street = await at(17);
    expect(street.band).toBe("street");
    expect(ids(street)).toContain(gathering);
    expect(ids(street)).not.toContain(over);
    expect(street.list.map((one) => one.id)).not.toContain(over);
  });

  it("has the newsroom stories that name a place in view, at that place, from a city's zoom (the owner, 13 November 2026)", async () => {
    const reporter = await person("reporter");
    await post(reporter);
    const story = { title: "Wexmoor council votes to rebuild the footbridge", description: "The council met on Tuesday.", url: "https://news.example/wexmoor-bridge", publishedAt: new Date().toISOString(), sourceName: "The Example Gazette" };
    const elsewhere = { title: "Rates held steady", description: "Nothing about any place here.", url: "https://news.example/rates", publishedAt: new Date().toISOString(), sourceName: "Example Wire" };
    await db.newsSource.upsert({ where: { key: "test:stories" }, create: { key: "test:stories", fetchedAt: new Date(), articles: [story, elsewhere] }, update: { articles: [story, elsewhere] } });
    forgetMapStories();
    const city = await view({ zoom: 11 });
    expect(city.stories.map((one) => [one.title, one.place.name, one.source])).toEqual([["Wexmoor council votes to rebuild the footbridge", "Wexmoor", "The Example Gazette"]]);
    expect(city.stories[0]).toMatchObject(WEXMOOR);
    // (never far out, where the heat says it; never when the layer is off; never on an event's map)
    expect((await view({ zoom: 5 })).stories).toEqual([]);
    expect((await view({ layers: ["reports"] })).stories).toEqual([]);
    // (a name is found whole, as written: never inside another word)
    const places = [{ slug: "port-merrin", name: "Port Merrin", latitude: 1, longitude: 1 }, { slug: "merrin", name: "Merrin", latitude: 2, longitude: 2 }];
    expect(placeNamed("Ferries stop at Port Merrin tonight", places)?.slug).toBe("port-merrin");
    expect(placeNamed("Merrinsville fair opens", places)).toBeNull();
  });

  it("says which pictures were recorded with WePeep's camera (the On scene tick)", async () => {
    const reporter = await person("reporter");
    const id = await post(reporter);
    await db.mediaAsset.create({ data: { postId: id, uploaderId: reporter, kind: "IMAGE", status: "READY", capturedInApp: true, captureHeading: 270, storageKey: `test/${id}.jpg`, mimeType: "image/jpeg", bytes: 10, sha256: `sha-${id}` } });
    const shown = (await view()).list.find((one) => one.id === id)!;
    expect(shown.onScene).toBe(true);
    // (and which way the camera faced, for an event's cones)
    expect(shown.heading).toBe(270);
  });
});

describe("an event's map", () => {
  it("has its reports alone, in the order they came, and its outline", async () => {
    const reporter = await person("reporter");
    const [one, two, other] = [await post(reporter), await post(reporter), await post(reporter)];
    const event = await db.incident.create({ data: { title: "Wexmoor flood", latitude: WEXMOOR.latitude, longitude: WEXMOOR.longitude, posts: { connect: [{ id: one }, { id: two }] } } });
    const got = await mapView({ box: ELSEWHERE, zoom: 14, time: "hour", layers: ["warnings"], eventId: event.id });
    expect(got.order).toEqual([one, two]);
    expect(ids(got)).not.toContain(other);
    expect(got.outline?.length).toBeGreaterThan(3);
  });
});

describe("asking for it", () => {
  it("takes a box that is one, the right way round, across the 180th meridian too", () => {
    expect(readBox("-1.8", "51.3", "-1.5", "51.6")).toEqual(BOX);
    expect(readBox("170", "-10", "190", "10")).toEqual({ west: 170, south: -10, east: -170, north: 10 });
    expect(readBox("-200", "-80", "200", "80")).toEqual({ west: -180, south: -80, east: 180, north: 80 });
    expect(readBox("x", "1", "2", "3")).toBeNull();
    expect(readBox("1", "50", "2", "40")).toBeNull();
  });
  it("answers the map, and refuses what is not a view of it", async () => {
    await post(await person("reporter"));
    const answer = await GET(new Request(`http://localhost/api/map?w=${BOX.west}&s=${BOX.south}&e=${BOX.east}&n=${BOX.north}&z=12&time=all`));
    expect(answer.status).toBe(200);
    const body = (await answer.json()) as { marks: unknown[]; total: number };
    expect(body.marks.length).toBeGreaterThan(0);
    expect((await GET(new Request("http://localhost/api/map?w=1&s=2&z=12"))).status).toBe(400);
    expect(MAP_VIEW_MAX).toBeGreaterThan(1000);
  });
});
