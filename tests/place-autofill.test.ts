// The place autofill (lib/places/us-places.ts, app/api/places/suggest, lib/posts/create.ts placeFor; the owner, 13 November
// 2026: "people should not have to type out the entire address or place ... it should already know"): the country's
// cities and towns found from a few letters, the nearest first, "St." and "Saint" alike; and a town chosen from them is
// on the map at once. Against a real (temporary) database for the last part. Places of the United States are real; the
// people are fictional.
import { describe, expect, it, vi } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

// (nobody signed in: the route asks who is looking, which needs a request a test has not got)
vi.mock("@/lib/accounts/session", async (original) => ({ ...(await original<typeof import("@/lib/accounts/session")>()), getViewer: async () => null }));

await withTestDatabase();
const { db } = await import("@/lib/db");
const { plain, usLabel, usPlaceByLabel, usPlacesNear, usPlacesStarting } = await import("@/lib/places/us-places");
const { GET } = await import("@/app/api/places/suggest/route");
const { createPost } = await import("@/lib/posts/create");

const stPaul = { latitude: 44.95, longitude: -93.09 };

describe("the country's places", () => {
  it("are found from a few letters, whole names first, the nearest first; 'St.' and 'Saint' alike", () => {
    expect(plain("St. Paul")).toBe("saint paul");
    expect(plain("Ft. Myers")).toBe("fort myers");
    const minne = usPlacesStarting("minnea", stPaul, 3).map(usLabel);
    expect(minne[0]).toBe("Minneapolis, MN");
    expect(usPlacesStarting("saint pa", stPaul, 3).map(usLabel)[0]).toBe("St. Paul, MN");
    // (a later word finds it too, after the names it begins)
    expect(usPlacesStarting("paul", stPaul, 20).map(usLabel)).toContain("St. Paul, MN");
    // (a state after a comma narrows them)
    expect(usPlacesStarting("springfield, il", null, 5).map(usLabel)).toEqual(["Springfield, IL"]);
    expect(usPlacesStarting("s")).toEqual([]);
  });

  it("are known by how they are written when chosen, and found around a spot", () => {
    expect(usPlaceByLabel("St. Paul, MN")).toMatchObject({ state: "MN" });
    expect(usPlaceByLabel("Nowhere At All, MN")).toBeNull();
    const near = usPlacesNear(stPaul, 15, 30).map(usLabel);
    expect(near[0]).toBe("St. Paul, MN");
    expect(near).toContain("Minneapolis, MN");
  });
});

describe("suggesting places", () => {
  it("answers the letters with places on WePeep first, then the country's, never the same town twice", async () => {
    await db.location.create({ data: { slug: "saint-paul", name: "Saint Paul", latitude: 44.9497, longitude: -93.0931 } });
    const asked = async (q: string) => ((await (await GET(new Request(`http://localhost/api/places/suggest?q=${encodeURIComponent(q)}`))).json()) as { places: { label: string; why: string }[] }).places;
    const saint = await asked("Saint P");
    expect(saint[0]).toMatchObject({ label: "Saint Paul", why: "known" });
    // (the Census's "St. Paul, MN" is the same town: not offered as well)
    expect(saint.map((one) => one.label)).not.toContain("St. Paul, MN");
    expect((await asked("Minneapo")).map((one) => one.label)).toContain("Minneapolis, MN");
    // (with nothing typed and nobody signed in, nothing to guess from)
    expect(await asked("")).toEqual([]);
  });

  it("puts a town chosen from the country's list on the map at once", async () => {
    const reporter = await db.user.create({ data: { email: "autofill@example.test", username: "autofill_reporter" }, select: { id: true } });
    await createPost(reporter.id, { type: "REPORT", headline: "Road closed by the river", body: "The river road is closed at the bridge this morning.", place: "Stillwater, MN" });
    const place = await db.location.findFirstOrThrow({ where: { name: "Stillwater, MN" }, select: { latitude: true, longitude: true, geocodedAt: true } });
    expect(place.latitude).toBeCloseTo(45.06, 1);
    expect(place.longitude).toBeCloseTo(-92.82, 1);
    expect(place.geocodedAt).toBeInstanceOf(Date);
  });
});
