// A person's own place, chosen when they join or later: saved by name only, and found from the device's position
// without that position ever leaving this server more precisely than about a kilometre. Against a real (temporary)
// database, with a stand-in for OpenStreetMap's search service: nothing here reaches the internet. The places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

withTestDatabase();
const { db } = await import("@/lib/db");
const { nearestPlaceName, readNominatimReverse, roughPosition } = await import("@/lib/places/geocode");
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
