// The Discover map's heat, its times and its marks (the owner, 22 October 2026: "use Mapbox Studio, and use a Dynamic
// Heatmaps and use Custom Location Markers"; the map redesign of 8 November 2026, docs/plans/map.md). The rules that must
// hold: the map shows the time chosen, the last 24 hours until another is; a newer post glows more than an old one, and
// the heat is the map of a region and gives way to the groups at a city's zoom; each mark says what its post's label is,
// by colour and by shape, and what kind of post it is (a local issue an amber pin, green once fixed; an appeal and a
// gathering pins of their own), and has a play mark on what plays, a blur on what is upsetting to see, an "On scene" tick
// for what WePeep's camera recorded, and is quieter once this phone has opened it; far out a group is how many it holds;
// an event is larger, with its time and count, and rings while it is developing; and the map is Mapbox's once there is a
// Mapbox token, light or dark.
import { afterEach, describe, expect, it, vi } from "vitest";

import { HEAT_COLOURS, HEAT_REACH, heatOpacityAt, ONE_POST } from "@/components/maps/heat";
import { BAND_FROM } from "@/lib/places/map-layers";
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

  it("is full over a region, fades as the map comes to a city, and is gone early in it, where the groups say it", () => {
    expect(heatOpacityAt(3)).toBe(heatOpacityAt(BAND_FROM.city));
    expect(heatOpacityAt(10)).toBeLessThan(heatOpacityAt(BAND_FROM.city));
    expect(heatOpacityAt(10)).toBeGreaterThan(0);
    expect(heatOpacityAt(11)).toBe(0);
    expect(heatOpacityAt(BAND_FROM.neighbourhood)).toBe(0);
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
  const mark = (extra: Partial<MapPost> = {}, options: { seen?: boolean; chosen?: boolean; number?: number; compact?: boolean; light?: boolean; street?: boolean } = {}) =>
    postMark(marksAt([item("one", 1, extra)], 12)[0], { now: NOW, seen: options.seen ?? false, chosen: options.chosen ?? false, number: options.number, compact: options.compact, light: options.light, street: options.street });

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

  it("has a play mark on what plays, a blur on what is upsetting to see, and is quieter once this phone has opened it", () => {
    expect(mark({ sort: "clip" }).html).toContain("mark-play");
    expect(mark({ media: { id: "m1", kind: "VIDEO", altText: null } }).html).toContain("mark-play");
    expect(mark({ media: { id: "m1", kind: "IMAGE", altText: null } }).html).not.toContain("mark-play");
    expect(mark({ sensitive: true, media: { id: "m1", kind: "IMAGE", altText: null } }).html).toContain('class="mark-blur"');
    expect(mark({}, { seen: true }).className).toContain("mark-seen");
    expect(mark({}, { seen: true }).strength!).toBeLessThan(mark().strength!);
  });

  it("has an On scene tick for what WePeep's camera recorded, and no picture with less data", () => {
    const picture = { media: { id: "m1", kind: "IMAGE" as const, altText: null } };
    expect(mark({ ...picture, onScene: true }).html).toContain("mark-onscene");
    expect(mark(picture).html).not.toContain("mark-onscene");
    expect(mark(picture).html).toContain("<img");
    expect(mark(picture, { light: true }).html).not.toContain("<img");
  });

  it("is a pin where it is a local issue (amber, green once fixed), an appeal or a gathering; a bubble for a report", () => {
    expect(mark({ layer: "issues" })).toMatchObject({ anchor: "bottom" });
    expect(mark({ layer: "issues" }).className).toContain("mark-pin");
    expect(mark({ layer: "issues" }).html).toContain("mark-issue");
    expect(mark({ layer: "issues", fixed: true }).html).toContain("mark-issue-fixed");
    expect(mark({ layer: "appeals", appeal: "LOST_PET" }).className).toContain("mark-pin-square");
    expect(mark({ layer: "gatherings" }).className).toContain("mark-pin");
    expect(mark()).toMatchObject({ anchor: "center" });
    expect(mark().className).not.toContain("mark-pin");
    // (and larger at a street's zoom)
    expect(mark({}, { street: true }).size).toBeGreaterThan(mark().size);
  });

  it("far out, is a plain disc with how many a group holds", () => {
    const group = postMark(marksAt([item("a", 1), item("b", 2), item("c", 3)], 3)[0], { now: NOW, seen: false, chosen: false, compact: true });
    expect(group.html).toContain("mark-group-face");
    expect(group.html).toContain(">3<");
    expect(group.html).not.toContain("<img");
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

  it("is larger for an event, with its last report's time and its count, and rings while it is developing", () => {
    const at = Date.UTC(2026, 10, 12, 14, 12);
    const developing = eventMark({ id: "e1", latitude: 1, longitude: 1, reports: 6, serious: false, developing: true, lastAt: at }, false, { reports: "reports" });
    expect(developing.size).toBeGreaterThan(mark({ evidence: 1 }).size);
    expect(developing.className).toContain("mark-developing");
    expect(developing.html).toMatch(/mark-dateline">[^<]*\d{1,2}[:.]\d{2}[^<]* · 6 reports</);
    expect(eventMark({ id: "e1", latitude: 1, longitude: 1, reports: 6, serious: false, developing: false, lastAt: at }, false).className).not.toContain("mark-developing");
    // (far out, where events lie close together: smaller, with no line under it to be written over another's)
    const far = eventMark({ id: "e1", latitude: 1, longitude: 1, reports: 6, serious: false, developing: true, lastAt: at }, false, { reports: "reports" }, true);
    expect(far.html).not.toContain("mark-dateline");
    expect(far.size).toBeLessThan(developing.size);
    expect(far.className).toContain("mark-developing");
  });

  it("is in the breaking red only for what official bodies say is serious", () => {
    expect(officialMark({ id: "w1", kind: "warning", serious: true, latitude: 1, longitude: 1 }, false).html).toContain("official-mark-serious");
    expect(officialMark({ id: "w2", kind: "warning", serious: false, latitude: 1, longitude: 1 }, false).html).not.toContain("official-mark-serious");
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

  it("is Mapbox's own dark style in the dark look, until a Studio one is set for it", async () => {
    expect((await provider("pk.test")).MAPBOX_STYLE_DARK).toBe("mapbox://styles/mapbox/dark-v11");
    vi.stubEnv("NEXT_PUBLIC_MAPBOX_STYLE_DARK", "mapbox://styles/prosophic/night");
    expect((await provider("pk.test")).MAPBOX_STYLE_DARK).toBe("mapbox://styles/prosophic/night");
  });

  it("is none without a Mapbox token (since 8 November 2026 there is no other map)", async () => {
    expect(await provider("")).toMatchObject({ mapboxMaps: false });
    expect(await provider("  ")).toMatchObject({ mapboxMaps: false });
  });
});
