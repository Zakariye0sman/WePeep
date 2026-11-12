// The Discover map's heat, its times and its marks (the owner, 22 October 2026: "use Mapbox Studio, and use a Dynamic
// Heatmaps and use Custom Location Markers"; the map redesign of 8 November 2026, docs/plans/map.md). The rules that must
// hold: the map shows the time chosen, the last 24 hours until another is; a newer post glows more than an old one, and
// the heat gives way to the marks close in; each mark says what its post's label is, by colour and by shape, and what
// kind of post it is, and has a play mark on what plays, a blur on what is upsetting to see, a dot until this phone has
// opened it; and the map is Mapbox's once there is a Mapbox token.
import { afterEach, describe, expect, it, vi } from "vitest";

import { HEAT_COLOURS, HEAT_REACH, heatOpacityAt, ONE_POST } from "@/components/maps/heat";
import { eventMark, officialMark, postMark } from "@/components/maps/marks";
import { marksAt } from "@/lib/places/map-clusters";
import { DEFAULT_TIME, MAP_TIMES, MARK_SMALLEST, spanOf, type MapPost } from "@/lib/places/map-layers";
import { heatWeight } from "@/lib/places/news-map";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 9, 22, 12);

const item = (id: string, hoursAgo: number, extra: Partial<MapPost> = {}): MapPost => ({
  id, kind: "Report", sort: "report", joiner: "from", title: `Post ${id}`, by: "Mara", at: NOW - hoursAgo * HOUR, exact: false, media: null,
  place: { slug: "harbour-row", name: "Harbour Row" }, latitude: 44.95, longitude: -93.09,
  layer: "reports", label: "UNVERIFIED", evidence: 0, sensitive: false, incidentId: null, ...extra,
});

describe("the time the map shows", () => {
  it("is the last 24 hours until another is chosen, and goes from an hour to everything", () => {
    expect(DEFAULT_TIME).toBe("day");
    expect(MAP_TIMES.map((one) => one.label)).toEqual(["1 hour", "24 hours", "Week", "Month", "All"]);
    expect([spanOf("hour"), spanOf("day"), spanOf("all")]).toEqual([HOUR, 24 * HOUR, Infinity]);
  });
});

describe("the heat", () => {
  it("is strongest for the newest posts, and never nothing for an old one", () => {
    const weights = [1, 50, 24 * 20, 24 * 90].map((hours) => heatWeight(hours * HOUR));
    expect(weights[0]).toBe(1);
    for (let at = 1; at < weights.length; at++) expect(weights[at]).toBeLessThan(weights[at - 1]);
    expect(weights.at(-1)).toBeGreaterThan(0);
  });

  it("is full far out, fades as the map is brought close, and is gone at street level, where the marks say it", () => {
    expect(heatOpacityAt(3)).toBe(heatOpacityAt(11));
    expect(heatOpacityAt(13)).toBeLessThan(heatOpacityAt(11));
    expect(heatOpacityAt(13)).toBeGreaterThan(0);
    expect(heatOpacityAt(15)).toBe(0);
    expect(heatOpacityAt(18)).toBe(0);
  });

  it("reaches well past a mark, so that a place's own posts glow around it", () => {
    expect(HEAT_REACH).toBeGreaterThan(MARK_SMALLEST);
  });

  it("is a soft green for one new post, and takes several in one spot to reach red", () => {
    const after = (posts: number) => 1 - (1 - ONE_POST) ** posts;
    const colourAt = (strength: number) => HEAT_COLOURS.findLast(([at]) => at <= strength)?.[1];
    expect(colourAt(after(1))).toBe("rgba(8, 117, 58, 0.85)");
    expect(after(3)).toBeLessThan(0.7);
    expect(after(8)).toBeGreaterThan(0.9);
    // an old post, a fifth as much, still shows
    expect(ONE_POST * heatWeight(40 * 24 * HOUR)).toBeGreaterThan(HEAT_COLOURS[0][0]);
  });
});

describe("a mark", () => {
  const mark = (extra: Partial<MapPost> = {}, options: { seen?: boolean; chosen?: boolean; number?: number } = {}) =>
    postMark(marksAt([item("one", 1, extra)], 12)[0], { now: NOW, seen: options.seen ?? false, chosen: options.chosen ?? false, number: options.number });

  it("is ringed in its label's colour, with its label's own shape on it, as on a card", () => {
    for (const [label, look] of [["VERIFIED", "label-verified"], ["UNVERIFIED", "label-unverified"], ["DISPUTED", "label-disputed"], ["FALSE", "label-false"], ["OPINION", "label-opinion"]] as const) {
      const html = mark({ label }).html;
      expect(html).toContain(`mark-face ${look}`);
      expect(html).toContain(`mark-label badge ${look}`);
    }
  });

  it("says what kind of post it is, on its picture too where it is not a report", () => {
    expect(mark({ layer: "issues" }).className).toContain("mark-issues");
    expect(mark({ layer: "issues", media: { id: "m1", kind: "IMAGE", altText: null } }).html).toContain("mark-kind");
    expect(mark({ media: { id: "m1", kind: "IMAGE", altText: null } }).html).not.toContain("mark-kind");
    expect(mark({ layer: "appeals", appeal: "MISSING_PERSON" }).html).not.toBe(mark({ layer: "appeals", appeal: "LOST_PET" }).html);
  });

  it("has a play mark on what plays, a blur on what is upsetting to see, and a dot until this phone has opened it", () => {
    expect(mark({ sort: "clip" }).html).toContain("mark-play");
    expect(mark({ media: { id: "m1", kind: "VIDEO", altText: null } }).html).toContain("mark-play");
    expect(mark({ media: { id: "m1", kind: "IMAGE", altText: null } }).html).not.toContain("mark-play");
    expect(mark({ sensitive: true, media: { id: "m1", kind: "IMAGE", altText: null } }).html).toContain('class="mark-blur"');
    expect(mark().html).toContain("mark-new");
    expect(mark({}, { seen: true }).html).not.toContain("mark-new");
  });

  it("is larger with more evidence, fainter with age, over the rest once touched, and numbered on an event's map", () => {
    expect(mark({ evidence: 0.9 }).size).toBeGreaterThan(mark({ evidence: 0 }).size);
    expect(postMark(marksAt([item("old", 24 * 20)], 12)[0], { now: NOW, seen: false, chosen: false }).strength).toBeLessThan(1);
    expect(mark({}, { chosen: true })).toMatchObject({ order: 1000 });
    expect(mark({}, { number: 3 }).html).toContain('<span class="mark-count mark-number">3</span>');
  });

  it("never writes what a post says into its HTML unescaped", () => {
    expect(mark({ place: { slug: "x", name: '<img src=x onerror="alert(1)">' } }).html).not.toContain("<img src=x");
  });

  it("has a mark of its own for an event and for something official, above the posts", () => {
    const event = eventMark({ id: "e1", latitude: 44.95, longitude: -93.09, reports: 4, serious: true }, false);
    expect(event.html).toContain("mark-serious");
    expect(event.html).toContain(">4<");
    const warning = officialMark({ id: "w1", kind: "warning", latitude: 44.9, longitude: -93 }, false);
    expect(warning.order).toBeGreaterThan(event.order);
    expect(event.order).toBeGreaterThan(mark().order);
  });
});

describe("whose map it is", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const provider = async (mapbox: string) => {
    vi.stubEnv("NEXT_PUBLIC_MAPBOX_TOKEN", mapbox);
    vi.resetModules();
    return import("@/lib/places/map-provider");
  };

  it("is Mapbox's once there is a Mapbox token, in Mapbox's own streets until a Studio style is set", async () => {
    const { mapboxMaps, MAPBOX_STYLE } = await provider("pk.test");
    expect(mapboxMaps).toBe(true);
    expect(MAPBOX_STYLE).toBe("mapbox://styles/mapbox/streets-v12");
  });

  it("is the owner's style from Mapbox Studio when it is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_MAPBOX_STYLE", "mapbox://styles/prosophic/news");
    const { MAPBOX_STYLE } = await provider("pk.test");
    expect(MAPBOX_STYLE).toBe("mapbox://styles/prosophic/news");
  });

  it("is none without a Mapbox token (since 8 November 2026 there is no other map)", async () => {
    expect(await provider("")).toMatchObject({ mapboxMaps: false });
    expect(await provider("  ")).toMatchObject({ mapboxMaps: false });
  });
});
