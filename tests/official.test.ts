// What official bodies say (lib/places/official.ts), read from feeds of the shapes they really have (each was looked at
// on 1 November 2026). Nothing here goes to the network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { closuresFrom, earthquakesFrom, forgetOfficial, officialReport, shapeOf, sheltersFrom, warningsFor, warningsFrom } from "@/lib/places/official";

const NOW = new Date("2026-11-01T12:00:00Z");
const LATER = "2026-11-02T00:00:00Z";
const EARLIER = "2026-11-01T06:00:00Z";

const warning = (over: Record<string, unknown> = {}, geometry: unknown = null) => ({ geometry, properties: { id: "urn:oid:1", event: "Dense Fog Advisory", areaDesc: "Kittson; West Marshall", severity: "Moderate", status: "Actual", messageType: "Alert", ends: LATER, expires: LATER, ...over } });
const closure = (over: Record<string, unknown> = {}, core: Record<string, unknown> = {}) => ({ id: "c1", geometry: { type: "MultiPoint", coordinates: [[-93.01883, 45.07922], [-93.0, 45.0]] }, properties: { core_details: { road_names: ["Co Rd 96"], direction: "eastbound", description: "Closed", ...core }, start_date: EARLIER, end_date: LATER, vehicle_impact: "all-lanes-closed", ...over } });
const shelter = (over: Record<string, unknown> = {}) => ({ geometry: { type: "Point", coordinates: [-93.27, 44.98] }, properties: { shelter_id: 7, shelter_name: "Roosevelt Rec Center", address: "4300 28th Ave S", city: "Minneapolis", state: "MN", shelter_status: "OPEN", ...over } });
const quake = (longitude: number, latitude: number, mag = 3.2) => ({ id: "us1", geometry: { type: "Point", coordinates: [longitude, latitude, 5] }, properties: { mag, place: "10 km W of Ely, Minnesota", type: "earthquake", url: "https://earthquake.usgs.gov/earthquakes/eventpage/us1" } });

describe("warnings", () => {
  it("are those in force: never a test, an exercise or one called off", () => {
    expect(warningsFrom({ features: [warning()] }, NOW).map((one) => one.title)).toEqual(["Dense Fog Advisory"]);
    for (const over of [{ status: "Test" }, { status: "Exercise" }, { status: "Draft" }, { messageType: "Cancel" }, { ends: EARLIER }]) {
      expect(warningsFrom({ features: [warning(over)] }, NOW), JSON.stringify(over)).toEqual([]);
    }
  });

  it("run to when they end, or failing that when they expire", () => {
    const [one] = warningsFrom({ features: [warning({ ends: null, expires: LATER })] }, NOW);
    expect(one.until).toBe(LATER);
  });

  it("are serious when Severe or Extreme", () => {
    const serious = (severity: string) => warningsFrom({ features: [warning({ severity })] }, NOW)[0].serious;
    expect([serious("Extreme"), serious("Severe"), serious("Moderate"), serious("Minor")]).toEqual([true, true, false, false]);
  });

  it("have a spot only if they have a shape: most are for named areas", () => {
    expect(warningsFrom({ features: [warning()] }, NOW)[0].latitude).toBeNull();
    const shaped = warningsFrom({ features: [warning({}, { type: "Polygon", coordinates: [[[-94, 45], [-92, 45], [-92, 47], [-94, 47]]] })] }, NOW)[0];
    expect([shaped.latitude, shaped.longitude]).toEqual([46, -93]);
    // (and the area itself, to draw: the owner's map spec, "outlined area with light hatching")
    expect(shaped.shape).toEqual({ type: "area", points: [[-94, 45], [-92, 45], [-92, 47], [-94, 47]] });
    expect(warningsFrom({ features: [warning()] }, NOW)[0].shape).toBeNull();
  });
});

describe("closed roads", () => {
  it("are those with every lane closed, begun and not yet over", () => {
    const [one] = closuresFrom({ features: [closure()] }, NOW);
    expect(one.title).toBe("Co Rd 96 closed eastbound");
    expect([one.latitude, one.longitude]).toEqual([45.07922, -93.01883]);   // (the feed has longitude first)
    for (const over of [{ vehicle_impact: "some-lanes-closed" }, { vehicle_impact: "unknown" }, { start_date: LATER }, { end_date: EARLIER }]) {
      expect(closuresFrom({ features: [closure(over)] }, NOW), JSON.stringify(over)).toEqual([]);
    }
  });

  it("say what the feed adds, and not just \"Closed\" again", () => {
    expect(closuresFrom({ features: [closure()] }, NOW)[0].detail).toBeNull();
    expect(closuresFrom({ features: [closure({}, { description: "Bridge repair" })] }, NOW)[0].detail).toBe("Bridge repair");
  });
});

it("shelters are those open now, with where they are", () => {
  const [one] = sheltersFrom({ features: [shelter()] });
  expect([one.title, one.detail, one.source]).toEqual(["Roosevelt Rec Center", "4300 28th Ave S, Minneapolis, MN", "FEMA"]);
  expect(sheltersFrom({ features: [shelter({ shelter_status: "CLOSED" })] })).toEqual([]);
});

it("earthquakes are those in the box round the state", () => {
  expect(earthquakesFrom({ features: [quake(-91.8, 47.9)] }).map((one) => one.title)).toEqual(["Magnitude 3.2 earthquake"]);
  expect(earthquakesFrom({ features: [quake(-151.8, 60.8)] })).toEqual([]);
  expect(earthquakesFrom({ features: [quake(-91.8, 47.9, 5.1)] })[0].serious).toBe(true);
});

it("nothing odd in a feed gets through as anything but what it is", () => {
  for (const feed of [null, {}, { features: "no" }, { features: [null, 3, {}] }]) {
    expect(warningsFrom(feed, NOW)).toEqual([]);
    expect(closuresFrom(feed, NOW)).toEqual([]);
    expect(sheltersFrom(feed)).toEqual([]);
    expect(earthquakesFrom(feed)).toEqual([]);
  }
});

describe("reading the feeds", () => {
  const asked: string[] = [];
  let answer: (url: string) => Response | Promise<Response>;

  beforeEach(() => {
    forgetOfficial();
    asked.length = 0;
    answer = () => Response.json({ features: [] });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(url);
      return answer(url);
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks each once while what it has is fresh", async () => {
    await officialReport(NOW);
    const first = asked.length;
    expect(first).toBe(4);
    await officialReport(new Date(NOW.getTime() + 60_000));
    expect(asked).toHaveLength(first);
  });

  it("asks once for everyone waiting at the same moment", async () => {
    await Promise.all([officialReport(NOW), officialReport(NOW), officialReport(NOW)]);
    expect(asked).toHaveLength(4);
  });

  it("names a feed it could not reach, so that an empty list does not say there is nothing to fear", async () => {
    answer = (url) => (url.includes("weather.gov") ? new Response("no", { status: 503 }) : Response.json({ features: [] }));
    expect(await officialReport(NOW)).toEqual({ items: [], failed: ["National Weather Service"] });
    answer = () => {
      throw new Error("no connection");
    };
    forgetOfficial();
    expect((await officialReport(NOW)).failed).toHaveLength(4);
  });

  it("keeps what it last read when a feed goes quiet, says so, and leaves it alone for a minute", async () => {
    answer = (url) => Response.json({ features: url.includes("weather.gov") ? [warning()] : [] });
    await officialReport(NOW);
    answer = () => new Response("no", { status: 500 });
    const later = new Date(NOW.getTime() + 6 * 60_000);
    const report = await officialReport(later);
    expect(report.items.map((one) => one.title)).toEqual(["Dense Fog Advisory"]);
    expect(report.failed).toContain("National Weather Service");
    const count = asked.length;
    await officialReport(new Date(later.getTime() + 1_000));
    expect(asked).toHaveLength(count);
  });

  it("does not go on showing a warning that has ended", async () => {
    answer = (url) => Response.json({ features: url.includes("weather.gov") ? [warning({ ends: "2026-11-01T12:30:00Z" })] : [] });
    expect((await officialReport(NOW)).items).toHaveLength(1);
    expect((await officialReport(new Date("2026-11-01T12:31:00Z"))).items).toEqual([]);
  });

  it("puts what is serious first", async () => {
    answer = (url) => Response.json({ features: url.includes("weather.gov") ? [warning({ id: "a" }), warning({ id: "b", event: "Tornado Warning", severity: "Extreme" })] : [] });
    expect((await officialReport(NOW)).items.map((one) => one.title)).toEqual(["Tornado Warning", "Dense Fog Advisory"]);
  });

  it("says a place's position rounded, and nothing of who is asking", async () => {
    await warningsFor({ latitude: 44.97781234, longitude: -93.26501234 }, NOW);
    expect(asked).toEqual(["https://api.weather.gov/alerts/active?point=44.98,-93.27"]);
    const sent = (fetch as unknown as { mock: { calls: [string, { headers: Record<string, string> }][] } }).mock.calls[0][1].headers;
    expect(Object.keys(sent).sort()).toEqual(["Accept", "User-Agent"]);
  });

  it("takes a place the weather service does not cover as having no warnings, not as a failure", async () => {
    answer = () => new Response("outside", { status: 400 });
    expect(await warningsFor({ latitude: 51.5, longitude: -0.12 }, NOW)).toEqual({ items: [], failed: [] });
  });
});

describe("what is drawn of an area or a road", () => {
  it("is a warning's area, or a closed road's line; never a spot, nor anything that is not a shape", () => {
    expect(shapeOf({ type: "LineString", coordinates: [[-93.1, 45], [-93, 45.1]] })).toEqual({ type: "line", points: [[-93.1, 45], [-93, 45.1]] });
    expect(shapeOf({ type: "MultiLineString", coordinates: [[[-93.1, 45], [-93, 45.1]], [[-92, 44], [-92.1, 44.1]]] })).toEqual({ type: "line", points: [[-93.1, 45], [-93, 45.1]] });
    for (const odd of [null, "Polygon", { type: "Point", coordinates: [-93, 45] }, { type: "MultiPoint", coordinates: [[-93, 45], [-92, 45]] }, { type: "Polygon", coordinates: [[[-93, 45], [-92, 45]]] }, { type: "LineString", coordinates: [["a", "b"], [500, 45]] }]) {
      expect(shapeOf(odd), JSON.stringify(odd)).toBeNull();
    }
  });

  it("keeps a long one to a few hundred points, its ends among them", () => {
    const long = Array.from({ length: 1000 }, (_, index) => [-93 + index / 10_000, 45]);
    const drawn = shapeOf({ type: "LineString", coordinates: long })!;
    expect(drawn.points.length).toBeLessThanOrEqual(200);
    expect(drawn.points[0]).toEqual(long[0]);
    expect(drawn.points.at(-1)).toEqual(long.at(-1));
  });
});
