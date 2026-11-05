// The Discover map's heat, its times and its markers (the owner, 22 October 2026: "use Mapbox Studio, and use a Dynamic
// Heatmaps and use Custom Location Markers"). The rules that must hold: the map shows the posts of the time chosen, and
// all of them until one is; a newer post glows more than an old one, and the heat gives way to the markers close in;
// each marker says what kind of post it is; and the map is Mapbox's once there is a Mapbox token, before Google's, and
// otherwise as it was.
import { afterEach, describe, expect, it, vi } from "vitest";

import { bubbleHtml } from "@/components/maps/bubble";
import { HEAT_COLOURS, HEAT_REACH, heatOpacityAt, ONE_POST } from "@/components/maps/leaflet-heat";
import { BUBBLE } from "@/components/maps/bubble";
import { heatWeight, MAP_TIMES, newsWithin, type MapNews } from "@/lib/places/news-map";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 9, 22, 12);

const item = (id: string, hoursAgo: number, sort: MapNews["sort"] = "report"): MapNews => ({
  id, kind: "Report", sort, joiner: "from", title: `Post ${id}`, by: "Mara", at: NOW - hoursAgo * HOUR, exact: false, media: null,
  place: { slug: "harbour-row", name: "Harbour Row" }, latitude: 44.95, longitude: -93.09,
});

describe("the time the map shows", () => {
  const news = [item("hour", 1), item("days", 50), item("weeks", 24 * 20), item("months", 24 * 90)];
  const ids = (time: (typeof MAP_TIMES)[number]["id"]) => newsWithin(news, time, NOW).map((one) => one.id);

  it("is every post until a time is chosen", () => {
    expect(ids("all")).toEqual(["hour", "days", "weeks", "months"]);
  });

  it("is the posts of the last day, week or month", () => {
    expect(ids("day")).toEqual(["hour"]);
    expect(ids("week")).toEqual(["hour", "days"]);
    expect(ids("month")).toEqual(["hour", "days", "weeks"]);
  });
});

describe("the heat", () => {
  it("is strongest for the newest posts, and never nothing for an old one", () => {
    const weights = [1, 50, 24 * 20, 24 * 90].map((hours) => heatWeight(hours * HOUR));
    expect(weights[0]).toBe(1);
    for (let at = 1; at < weights.length; at++) expect(weights[at]).toBeLessThan(weights[at - 1]);
    expect(weights.at(-1)).toBeGreaterThan(0);
  });

  it("is full far out, fades as the map is brought close, and is gone at street level, where the markers say it", () => {
    expect(heatOpacityAt(3)).toBe(heatOpacityAt(11));
    expect(heatOpacityAt(13)).toBeLessThan(heatOpacityAt(11));
    expect(heatOpacityAt(13)).toBeGreaterThan(0);
    expect(heatOpacityAt(15)).toBe(0);
    expect(heatOpacityAt(18)).toBe(0);
  });

  it("is gone by the slider's closest on a phone", async () => {
    const { radiusAt, zoomFor } = await import("@/lib/places/news-map");
    expect(heatOpacityAt(zoomFor(radiusAt(0), 45, 390))).toBe(0);
  });

  it("reaches well past a bubble, so that a place's own posts glow around it", () => {
    expect(HEAT_REACH).toBeGreaterThan(BUBBLE);
  });

  it("is a soft green for one new post, and takes several in one spot to reach red", () => {
    // (on the free map each post covers what is under it by ONE_POST of what is left)
    const after = (posts: number) => 1 - (1 - ONE_POST) ** posts;
    const colourAt = (strength: number) => HEAT_COLOURS.findLast(([at]) => at <= strength)?.[1];
    expect(colourAt(after(1))).toBe("rgba(8, 117, 58, 0.85)");
    expect(after(3)).toBeLessThan(0.7);
    expect(after(8)).toBeGreaterThan(0.9);
    // an old post, a fifth as much, still shows
    expect(ONE_POST * heatWeight(40 * 24 * HOUR)).toBeGreaterThan(HEAT_COLOURS[0][0]);
  });
});

describe("a marker", () => {
  const marker = (sort: MapNews["sort"], file: "IMAGE" | "VIDEO" | null = null) =>
    bubbleHtml({ latitude: 44.95, longitude: -93.09, news: [{ ...item("one", 1, sort), media: file ? { id: "m1", kind: file, altText: null } : null }] });

  it("is ringed by what kind of post it shows", () => {
    for (const sort of ["report", "footage", "issue", "clip"] as const) expect(marker(sort)).toContain(`news-bubble-face news-bubble-${sort}`);
  });

  it("has a play mark on what plays (a clip, or a video, whatever the post), and none on a photo or on words", () => {
    expect(marker("clip")).toContain("news-bubble-play");
    expect(marker("footage", "VIDEO")).toContain("news-bubble-play");
    expect(marker("report", "VIDEO")).toContain("news-bubble-play");
    expect(marker("footage", "IMAGE")).not.toContain("news-bubble-play");
    expect(marker("report")).not.toContain("news-bubble-play");
    expect(marker("issue", "IMAGE")).not.toContain("news-bubble-play");
  });
});

describe("whose map it is", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const provider = async (mapbox: string, google: string) => {
    vi.stubEnv("NEXT_PUBLIC_MAPBOX_TOKEN", mapbox);
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_MAPS_KEY", google);
    vi.resetModules();
    return import("@/lib/places/map-provider");
  };

  it("is Mapbox's once there is a Mapbox token, even with a Google key, in Mapbox's own streets until a Studio style is set", async () => {
    const { mapboxMaps, googleMaps, MAPBOX_STYLE } = await provider("pk.test", "google-key");
    expect(mapboxMaps).toBe(true);
    expect(googleMaps).toBe(false);
    expect(MAPBOX_STYLE).toBe("mapbox://styles/mapbox/streets-v12");
  });

  it("is the owner's style from Mapbox Studio when it is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_MAPBOX_STYLE", "mapbox://styles/prosophic/news");
    const { MAPBOX_STYLE } = await provider("pk.test", "");
    expect(MAPBOX_STYLE).toBe("mapbox://styles/prosophic/news");
  });

  it("is Google's with only a Google key, and OpenStreetMap's with neither", async () => {
    expect(await provider("", "google-key")).toMatchObject({ mapboxMaps: false, googleMaps: true });
    expect(await provider("  ", "")).toMatchObject({ mapboxMaps: false, googleMaps: false });
  });
});
