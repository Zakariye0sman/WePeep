// A person's own place, chosen when they join or later: saved by name only, and found from the device's position
// without that position ever leaving this server more precisely than about a kilometre. Against a real (temporary)
// database, with a stand-in for OpenStreetMap's search service: nothing here reaches the internet. The places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { closePosition, nearestPlaceName, readNominatimReverse, readNominatimSpot, roughPosition, spotName } = await import("@/lib/places/geocode");
const { nameTheSpot, queueUnnamedSpots, SPOT_JOB } = await import("@/lib/places/spot");
const { setHomePlace } = await import("@/lib/places/home");

describe("a position from a device", () => {
  it("is rounded to about a kilometre before anything is done with it", () => {
    expect(roughPosition(51.507351, -0.127758)).toEqual({ latitude: 51.51, longitude: -0.13 });
    for (const [latitude, longitude] of [[91, 0], [0, 181], [Number.NaN, 0], ["51.5", 0], [null, 0]]) expect(roughPosition(latitude, longitude)).toBeNull();
  });

  it("becomes the name of the most local town or city the search service gives", () => {
    expect(readNominatimReverse({ address: { town: "Ashby Vale", county: "Wold County", country: "Examplia" } })).toBe("Ashby Vale");
    expect(readNominatimReverse({ address: { city: "Port Merrin", suburb: "Old Quay" } })).toBe("Port Merrin");
    expect(readNominatimReverse({ address: { county: "Lower Fen" } })).toBe("Lower Fen");
    for (const answer of [{ error: "Unable to geocode" }, { address: {} }, null, "text"]) expect(readNominatimReverse(answer)).toBeNull();
  });

  it("is sent only rounded, and finding nothing or failing gives no name rather than an error", async () => {
    const sent: number[][] = [];
    expect(await nearestPlaceName(52.123456, 1.987654, async (latitude, longitude) => (sent.push([latitude, longitude]), "Holloway"))).toBe("Holloway");
    expect(sent).toEqual([[52.12, 1.99]]);
    expect(await nearestPlaceName(52.1, 1.9, async () => null)).toBeNull();
    expect(await nearestPlaceName(52.1, 1.9, async () => { throw new Error("no connection"); })).toBeNull();
    await expect(nearestPlaceName("north", 1.9, async () => "Holloway")).rejects.toThrow();
  });
});

describe("a person's place", () => {
  it("is saved by name, joins an existing place of the same name, and is cleared when emptied", async () => {
    const { id } = await db.user.create({ data: { email: "joiner@example.test", username: "new_joiner" }, select: { id: true } });
    const existing = await db.location.create({ data: { slug: "tanner-street", name: "Tanner Street" } });

    expect(await setHomePlace(id, "  Quarry   Vale ")).toEqual({ slug: "quarry-vale", name: "Quarry Vale" });
    expect((await db.user.findUniqueOrThrow({ where: { id }, select: { homeLocation: { select: { name: true } } } })).homeLocation?.name).toBe("Quarry Vale");

    expect(await setHomePlace(id, "tanner street")).toEqual({ slug: "tanner-street", name: "Tanner Street" });
    expect((await db.user.findUniqueOrThrow({ where: { id } })).homeLocationId).toBe(existing.id);
    expect(await db.location.count({ where: { slug: "tanner-street" } })).toBe(1);

    expect(await setHomePlace(id, "   ")).toBeNull();
    expect((await db.user.findUniqueOrThrow({ where: { id } })).homeLocationId).toBeNull();
  });
});

describe("a post's exact position", () => {
  it("is put into words: the street, the neighbourhood, the town, never a house number or a building", () => {
    const answer = (address: Record<string, string>) => readNominatimSpot({ address });
    expect(answer({ house_number: "12", road: "Hennepin Avenue", neighbourhood: "Downtown West", city: "Minneapolis", building: "Foshay Tower" })).toBe("Hennepin Avenue, Downtown West, Minneapolis");
    expect(answer({ park: "Loring Park", city: "Minneapolis" })).toBe("Loring Park, Minneapolis");
    expect(answer({ village: "Quarry Vale" })).toBe("Quarry Vale");
    expect(readNominatimSpot({ error: "Unable to geocode" })).toBeNull();
    expect(readNominatimSpot({ address: {} })).toBeNull();
    expect(closePosition(44.977812, -93.265011)).toEqual({ latitude: 44.9778, longitude: -93.265 });
  });

  it("is looked up to about ten metres, and a failure is a failure (to try again), not a name", async () => {
    const asked: number[][] = [];
    expect(await spotName(44.977812, -93.265011, async (latitude, longitude) => (asked.push([latitude, longitude]), "Hennepin Avenue, Minneapolis"))).toBe("Hennepin Avenue, Minneapolis");
    expect(asked).toEqual([[44.9778, -93.265]]);
    await expect(spotName(44.97, -93.26, async () => { throw new Error("the map search answered 503"); })).rejects.toThrow("503");
  });

  it("is named in the background once, kept with the post, and only for a post whose reporter shared it", async () => {
    const author = await db.user.create({ data: { email: `spotter-${Date.now()}@example.test`, username: `spotter_${Date.now() % 100000}` }, select: { id: true } });
    const shared = await db.post.create({ data: { type: "REPORT", authorId: author.id, body: "The footbridge is closed.", preciseLocationOptIn: true, preciseLatitude: 44.9778, preciseLongitude: -93.265 }, select: { id: true } });
    const unnamed = await db.post.create({ data: { type: "REPORT", authorId: author.id, body: "A street with no name.", preciseLocationOptIn: true, preciseLatitude: 0, preciseLongitude: 0 }, select: { id: true } });
    const plain = await db.post.create({ data: { type: "REPORT", authorId: author.id, body: "No exact position." }, select: { id: true } });
    // the posts made before this existed are queued, a few at a time, once
    expect(await queueUnnamedSpots()).toBe(2);
    expect(await queueUnnamedSpots()).toBe(0);
    expect(await db.job.count({ where: { type: SPOT_JOB } })).toBe(2);
    await nameTheSpot(shared.id, async () => "Hennepin Avenue, Minneapolis");
    await nameTheSpot(unnamed.id, async () => null);
    await nameTheSpot(plain.id, async () => "Should not be asked");
    const label = async (id: string) => (await db.post.findUniqueOrThrow({ where: { id }, select: { preciseLabel: true } })).preciseLabel;
    expect([await label(shared.id), await label(unnamed.id), await label(plain.id)]).toEqual(["Hennepin Avenue, Minneapolis", "", null]);
    // (asked again, a named spot is not looked up twice)
    await nameTheSpot(shared.id, async () => { throw new Error("asked twice"); });
  });
});
