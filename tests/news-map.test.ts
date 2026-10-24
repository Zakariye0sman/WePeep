// The Discover page's map of news. The rules that must hold: a post sits at the centre of its place, and only where its
// reporter chose to share an exact position for that post is it put there instead; replies, removed posts and posts
// with no position at all are never on it; a place with no position is still listed; the slider's radius and the
// map's zoom say the same thing both ways; posts that would overlap are one bubble and come apart closer in; and the
// map never opens on nothing while there is news to show. Against a real (temporary) database for the first part.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { mapNews, placesOffTheMap } = await import("@/lib/places/map-news");
const { bubbleName, bubblesAt, kmBetween, onePlace, radiusAt, radiusLabel, radiusShown, RADIUS_MAX_KM, RADIUS_MIN_KM, SLIDER_STEPS, startView, stepFor, usesMiles, zoomFor } = await import("@/lib/places/news-map");
type MapNews = import("@/lib/places/news-map").MapNews;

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
  // she shared exactly where this one was...
  await post({ headline: "Bridge closed", type: "LOCAL_ISSUE", locationId: harbour.id, preciseLocationOptIn: true, preciseLatitude: WHERE_SHE_STOOD.latitude, preciseLongitude: WHERE_SHE_STOOD.longitude, createdAt: at(2) });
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

describe("the credit on the map", () => {
  // OpenStreetMap's data may be used on one condition: that the map says whose it is, with a link to the licence,
  // where it can be read without anyone doing anything. Their rules let it fold away after five seconds, or once the
  // map is used, as long as it can be brought back; they do not let it be hidden, put under the map, or left out.
  // (What it does in a browser is in e2e/app.spec.ts.)
  it("names OpenStreetMap, with its licence, and stays open at least the five seconds their rules ask", async () => {
    const { CREDIT_HTML, CREDIT_OPEN_MS } = await import("@/components/maps/map-credit");
    expect(CREDIT_HTML).toBe('&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors');
    expect(CREDIT_OPEN_MS).toBeGreaterThanOrEqual(5000);
  });

  it("is on every map, in place of Leaflet's own corner, and opens as the map does", async () => {
    const { readFile } = await import("node:fs/promises");
    // (every OpenStreetMap map: the Discover page's, drawn by maps/leaflet-engine.ts, and a place's own)
    for (const file of ["src/components/maps/leaflet-engine.ts", "src/components/maps/places-map.tsx"]) {
      const source = await readFile(file, "utf8");
      expect(source, file).toMatch(/addMapCredit\(L, map\);/);
      expect(source.match(/L\.map\(/g), file).toHaveLength(1);   // (one map in the file, and it has the credit)
    }
    const credit = await readFile("src/components/maps/map-credit.ts", "utf8");
    expect(credit).toMatch(/control\.addTo\(map\);[\s\S]*\n  open\(\);\n/);   // (put on the map, and open from the start)
    expect(credit).toContain('<span class="map-credit-text">${CREDIT_HTML}</span>');
  });

  it("is hidden by no style: only its words fold, and only when it says it is folded", async () => {
    const { readFile } = await import("node:fs/promises");
    const styles = await readFile("src/app/globals.css", "utf8");
    const hiding = /display:\s*none|visibility:\s*hidden|opacity:\s*0(?![.\d])|font-size:\s*0|(?:left|top|text-indent):\s*-\d{3,}/;
    const rules = [...styles.matchAll(/([^{}]*\.map-credit[^{}]*)\{([^{}]*)\}/g)].map((rule) => ({ selector: rule[1].trim().split("\n").pop()!.trim(), body: rule[2] }));
    expect(rules.length).toBeGreaterThanOrEqual(4);
    const hidden = rules.filter((rule) => hiding.test(rule.body)).map((rule) => rule.selector);
    expect(hidden).toEqual(['.map-credit[data-open="false"] .map-credit-text']);
    expect(rules.find((rule) => rule.selector === ":root .leaflet-container .map-credit")!.body).toMatch(/font-size: 1[1-4]px/);
  });
});

describe("the radius slider", () => {
  it("goes from a few streets to most of a continent, each step further by the same share", () => {
    expect(radiusAt(0)).toBeCloseTo(RADIUS_MIN_KM);
    expect(radiusAt(SLIDER_STEPS)).toBeCloseTo(RADIUS_MAX_KM);
    expect(radiusAt(51) / radiusAt(50)).toBeCloseTo(radiusAt(11) / radiusAt(10));
    expect(radiusAt(-5)).toBeCloseTo(RADIUS_MIN_KM);   // (never off either end)
    expect(radiusAt(400)).toBeCloseTo(RADIUS_MAX_KM);
  });

  it("is where it was put when the map answers back", () => {
    for (let step = 0; step <= SLIDER_STEPS; step += 1) expect(stepFor(radiusAt(step))).toBe(step);
    expect(stepFor(0.001)).toBe(0);
    expect(stepFor(1e9)).toBe(SLIDER_STEPS);
  });

  it("means the same as the map's zoom, both ways, on any screen", () => {
    for (const [radius, latitude, size] of [[2, 44.95, 390], [25, 0, 900], [800, 60, 640]] as const) {
      expect(radiusShown(zoomFor(radius, latitude, size), latitude, size)).toBeCloseTo(radius);
    }
    // one zoom level closer shows half as far; a screen twice the size shows as far one level closer
    expect(radiusShown(11, 45, 400)).toBeCloseTo(radiusShown(10, 45, 400) / 2);
    expect(zoomFor(10, 45, 800)).toBeCloseTo(zoomFor(10, 45, 400) + 1);
    // and the radius is over the ground: at this zoom the whole world's width is 256 * 2^8 pixels at the equator
    expect(radiusShown(8, 0, 512)).toBeCloseTo((40075 / (256 * 2 ** 8)) * 256, 0);
  });

  it("is said in the reader's own measure", () => {
    expect(usesMiles("en-US")).toBe(true);
    expect(usesMiles("en-GB")).toBe(true);
    expect(usesMiles("fr-FR")).toBe(false);
    expect(usesMiles("so")).toBe(false);
    expect(usesMiles(undefined)).toBe(false);
    expect(radiusLabel(0.5, false)).toBe("500 m");
    expect(radiusLabel(2.54, false)).toBe("2.5 km");
    expect(radiusLabel(25.2, false)).toBe("25 km");
    expect(radiusLabel(1234, false)).toBe("1,200 km");
    expect(radiusLabel(16.09344, true)).toBe("10 mi");
    expect(radiusLabel(0.8, true)).toBe("0.5 mi");
  });
});

describe("the bubbles", () => {
  const item = (id: string, at: number, position: { latitude: number; longitude: number }, place: string | null = "Harbour Row"): MapNews => ({
    id, kind: "Report", sort: "report", joiner: "from", title: `Post ${id}`, by: "Mara", at, exact: false, media: null,
    place: place ? { slug: place.toLowerCase().replace(/ /g, "-"), name: place } : null, ...position,
  });
  // two places about 15 km apart, and two posts in the first
  const news = [item("a", 1, HARBOUR), item("b", 3, HARBOUR), item("c", 2, { latitude: 44.973, longitude: -93.284 }, "Mill Street")];

  it("are one for the posts of one place, with the newest first, however close the map is", () => {
    for (const zoom of [3, 10, 18]) {
      const here = bubblesAt(news, zoom).find((bubble) => bubble.news.some((one) => one.id === "a"))!;
      expect(here.news.map((one) => one.id).filter((id) => id !== "c")).toEqual(["b", "a"]);
    }
  });

  it("are one for places that would overlap on the screen, and come apart as the map is brought closer", () => {
    expect(bubblesAt(news, 4)).toHaveLength(1);
    expect(bubblesAt(news, 4)[0].news.map((one) => one.id)).toEqual(["b", "c", "a"]);
    expect(bubblesAt(news, 4)[0]).toMatchObject(HARBOUR);   // (it sits where its newest post does)
    const apart = bubblesAt(news, 12);
    expect(apart.map((bubble) => bubble.news.map((one) => one.id))).toEqual([["b", "a"], ["c"]]);
  });

  it("are named for what they hold, and for the one place when everything in them is from it", () => {
    const [together] = bubblesAt(news, 4);
    expect(bubbleName(together)).toBe("3 posts. The newest: Report from Harbour Row: Post b");
    expect(onePlace(together.news)).toBeNull();
    const [harbour, mill] = bubblesAt(news, 12);
    expect(onePlace(harbour.news)).toEqual({ slug: "harbour-row", name: "Harbour Row" });
    expect(bubbleName(mill)).toBe("Report from Mill Street: Post c");
    expect(onePlace([item("z", 1, HARBOUR, null)])).toBeNull();
    expect(bubbleName({ ...HARBOUR, news: [item("z", 1, HARBOUR, null)] })).toBe("Report: Post z");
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
