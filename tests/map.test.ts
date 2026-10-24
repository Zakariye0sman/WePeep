// The map: looking places up by name, and the map tiles this site serves. Against a real (temporary) database, with
// stand-ins for OpenStreetMap's search and tile services: nothing here reaches the internet. The places are fictional.
import { beforeEach, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { geocodeDue, readNominatim, resetGeocodePacing } = await import("@/lib/places/geocode");
const { MapTiles, tileNumbers } = await import("@/lib/places/tiles");

describe("what the search service sends", () => {
  it("is read as a place's centre, region and country", () => {
    expect(readNominatim([{ lat: "52.1", lon: "-1.25", address: { state: "Wold County", country: "Examplia" } }])).toEqual({ latitude: 52.1, longitude: -1.25, region: "Wold County", country: "Examplia" });
    expect(readNominatim([{ lat: "52.1", lon: "-1.25", address: { county: "Lower Fen" } }])).toEqual({ latitude: 52.1, longitude: -1.25, region: "Lower Fen", country: null });
  });

  it("is nothing when nothing was found, or what was found is not a position", () => {
    for (const answer of [[], {}, null, [{ lat: "north", lon: "1" }], [{ lat: "95", lon: "1" }], [{ lat: "1", lon: "200" }]]) expect(readNominatim(answer)).toBeNull();
  });
});

describe("putting places on the map", () => {
  let clock = 1_000_000_000_000;
  beforeEach(() => {
    resetGeocodePacing();
  });

  it("looks up one place at a time, paced, sends only its name, and keeps the centre it finds", async () => {
    await db.location.create({ data: { slug: "ashby-vale", name: "Ashby Vale" } });
    const town = await db.location.create({ data: { slug: "holloway", name: "Holloway", region: "Wold County" } });
    await db.location.create({ data: { slug: "tanner-street", name: "Tanner Street", parentId: town.id } });
    const asked: string[] = [];
    const lookup = async (name: string) => {
      asked.push(name);
      return name.startsWith("Ashby") ? { latitude: 51.5, longitude: -0.12, region: "Wold County", country: "Examplia" } : name.startsWith("Holloway") ? null : { latitude: 51.51, longitude: -0.13, region: null, country: null };
    };
    expect(await geocodeDue(lookup, () => clock)).toBe(true);
    expect(await geocodeDue(lookup, () => clock + 500)).toBe(false);   // not straight away
    expect(await geocodeDue(lookup, () => (clock += 3000))).toBe(true);
    expect(await geocodeDue(lookup, () => (clock += 3000))).toBe(true);
    expect(await geocodeDue(lookup, () => (clock += 3000))).toBe(false);   // nothing left to look up
    expect(asked).toEqual(["Ashby Vale", "Holloway, Wold County", "Tanner Street, Holloway"]);   // a neighbourhood within its place

    const places = await db.location.findMany({ orderBy: { createdAt: "asc" }, select: { name: true, latitude: true, longitude: true, region: true, country: true, geocodedAt: true } });
    expect(places.map((place) => [place.name, place.latitude, place.longitude, place.region, place.country])).toEqual([
      ["Ashby Vale", 51.5, -0.12, "Wold County", "Examplia"],
      ["Holloway", null, null, "Wold County", null],   // found nothing: not on the map, and not asked again soon
      ["Tanner Street", 51.51, -0.13, null, null],
    ]);
    expect(places.every((place) => place.geocodedAt)).toBe(true);
  });

  it("tries again later when the service could not be asked, and looks again much later for a name that found nothing", async () => {
    const place = await db.location.create({ data: { slug: "port-merrin", name: "Port Merrin" } });
    expect(await geocodeDue(async () => { throw new Error("no connection"); }, () => (clock += 3000))).toBe(false);
    expect((await db.location.findUniqueOrThrow({ where: { id: place.id } })).geocodedAt).toBeNull();
    expect(await geocodeDue(async () => ({ latitude: 50.1, longitude: -5.5, region: null, country: null }), () => (clock += 3000))).toBe(true);
    expect((await db.location.findUniqueOrThrow({ where: { id: place.id } })).latitude).toBe(50.1);

    const holloway = await db.location.findUniqueOrThrow({ where: { slug: "holloway" } });
    clock += 31 * 86_400_000;
    await db.location.update({ where: { id: holloway.id }, data: { geocodedAt: new Date(clock - 31 * 86_400_000) } });
    expect(await geocodeDue(async () => ({ latitude: 52.2, longitude: 0.1, region: null, country: null }), () => clock)).toBe(true);
    expect((await db.location.findUniqueOrThrow({ where: { id: holloway.id } })).latitude).toBe(52.2);
  });
});

describe("map tiles", () => {
  it("are asked for only at real tile addresses", () => {
    expect(tileNumbers("3", "2", "5")).toEqual({ z: 3, x: 2, y: 5 });
    for (const [z, x, y] of [["19", "0", "0"], ["3", "8", "0"], ["3", "0", "8"], ["-1", "0", "0"], ["3", "1.5", "0"], ["3", "..", "0"], ["3", "0", "0;rm"]]) expect(tileNumbers(z, x, y)).toBeNull();
  });

  it("are fetched once and kept, a few at a time", async () => {
    const asked: string[] = [];
    const tiles = new MapTiles(async (url) => {
      asked.push(url);
      return Buffer.from(`tile at ${url}`);
    });
    const [first, again] = await Promise.all([tiles.get("4", "8", "5"), tiles.get("4", "8", "5")]);
    expect(first?.toString()).toBe("tile at https://tile.openstreetmap.org/4/8/5.png");
    expect(again).toBe(first);
    expect(await tiles.get("4", "8", "5")).toBe(first);
    expect(asked).toEqual(["https://tile.openstreetmap.org/4/8/5.png"]);
    expect(await tiles.get("40", "8", "5")).toBeNull();
    expect(asked).toHaveLength(1);

    const failing = new MapTiles(async () => {
      throw new Error("no connection");
    });
    expect(await failing.get("1", "0", "0")).toBeNull();
  });
});
