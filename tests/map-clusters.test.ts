// The map's marks, grouped by zoom on the server, and an event's outline (lib/places/map-clusters.ts,
// lib/places/map-layers.ts; docs/plans/map.md steps 2 to 4). No database: posts are made up here.
import { describe, expect, it } from "vitest";

import { GROUP_POSTS, marksAt, markName, outlineOf } from "@/lib/places/map-clusters";
import { inViewWords, layerOf, markSize, markStrength, MARK_LARGEST, MARK_SMALLEST, type MapPost, type PostLayer } from "@/lib/places/map-layers";
import { kmBetween } from "@/lib/places/news-map";

const HOUR = 3_600_000;
let made = 0;
function post(at: { latitude: number; longitude: number }, extra: Partial<MapPost> = {}): MapPost {
  made += 1;
  return {
    id: `post${String(made).padStart(3, "0")}`,
    kind: "Report",
    sort: "report",
    joiner: "from",
    title: `Report ${made}`,
    by: "@reporter",
    at: 1_000_000 + made * HOUR,
    place: { slug: "wexmoor", name: "Wexmoor" },
    exact: false,
    media: null,
    layer: "reports",
    label: "UNVERIFIED",
    evidence: 0,
    sensitive: false,
    incidentId: null,
    ...at,
    ...extra,
  };
}
const WEXMOOR = { latitude: 51.4321, longitude: -1.6789 };
const HOLLOWAY = { latitude: 51.47, longitude: -1.62 };   // (about 6 km away)

describe("the marks", () => {
  it("are one for the posts of one spot at any zoom, with the highest layer and then the newest on top", () => {
    const report = post(WEXMOOR);
    const newer = post(WEXMOOR);
    const issue = post(WEXMOOR, { layer: "issues" });
    for (const zoom of [3, 12, 19]) {
      const [mark, ...others] = marksAt([report, issue, newer], zoom);
      expect(others).toEqual([]);
      expect(mark.news.map((one) => one.id)).toEqual([newer.id, report.id, issue.id]);
      expect([mark.count, mark.spread, mark.latitude]).toEqual([3, false, WEXMOOR.latitude]);
    }
  });
  it("are one for spots that would overlap on the screen, and come apart as the map is brought closer", () => {
    const here = post(WEXMOOR, { label: "VERIFIED" });
    const there = post(HOLLOWAY);
    const far = marksAt([here, there], 8);
    expect(far).toHaveLength(1);
    expect(far[0]).toMatchObject({ count: 2, verified: 1, spread: true });
    expect(marksAt([here, there], 14)).toHaveLength(2);
  });
  it("send at most a few posts each, and say how many they hold in all", () => {
    const many = Array.from({ length: GROUP_POSTS + 15 }, () => post(WEXMOOR));
    const [mark] = marksAt(many, 10);
    expect(mark.news).toHaveLength(GROUP_POSTS);
    expect(mark.count).toBe(GROUP_POSTS + 15);
    expect(markName(mark)).toMatch(new RegExp(`^${GROUP_POSTS + 15} posts\\. On top: Report from Wexmoor: `));
  });
  it("keep thousands of posts quick", () => {
    const lots = Array.from({ length: 5000 }, (_, index) => post({ latitude: 51 + (index % 70) / 100, longitude: -2 + Math.floor(index / 70) / 100 }));
    const started = performance.now();
    const marks = marksAt(lots, 12);
    expect(performance.now() - started).toBeLessThan(3000);   // (on a slow machine; it is a few tens of milliseconds)
    expect(marks.reduce((sum, mark) => sum + mark.count, 0)).toBe(5000);
  });
});

describe("a mark's look", () => {
  it("is larger with more evidence, never past its largest, and fades with age to a little over half by a week", () => {
    expect([markSize(0), markSize(1), markSize(7), markSize(Number.NaN)]).toEqual([MARK_SMALLEST, MARK_LARGEST, MARK_LARGEST, MARK_SMALLEST]);
    expect(markSize(0.25)).toBeGreaterThan(MARK_SMALLEST);
    // (the owner's map spec: "last hour at full strength, older reports lighter, so now pops")
    expect([markStrength(HOUR / 2), markStrength(HOUR), markStrength(7 * 24 * HOUR), markStrength(40 * 24 * HOUR)]).toEqual([1, 1, 0.55, 0.55]);
    const later = [2 * HOUR, 6 * HOUR, 24 * HOUR, 2 * 24 * HOUR].map(markStrength);
    for (const [index, strength] of later.entries()) {
      expect(strength).toBeLessThan(index ? later[index - 1] : 1);
      expect(strength).toBeGreaterThan(0.55);
    }
  });
  it("is on the layer of what the post is", () => {
    const of = (extra: Record<string, unknown>): PostLayer => layerOf({ type: "REPORT", ...extra });
    expect([of({}), of({ type: "LOCAL_ISSUE" }), of({ appeal: "LOST_PET" }), of({ asking: true }), of({ gathering: true }), of({ type: "FOOTAGE" })]).toEqual(["reports", "issues", "appeals", "requests", "gatherings", "reports"]);
  });
  it("says what is in view", () => {
    expect(inViewWords(0, 0).phrase).toBe("Nothing reported in view.");
    expect(inViewWords(12, 3)).toEqual({ phrase: "{count} reports in view, {verified} verified.", values: { count: 12, verified: 3 } });
    expect(inViewWords(1, 0).phrase).toBe("1 report in view.");
  });
});

describe("an event's outline", () => {
  it("is nothing with no reports, and a circle about one spot", () => {
    expect(outlineOf([])).toBeNull();
    const ring = outlineOf([WEXMOOR, WEXMOOR])!;
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const [longitude, latitude] of ring) expect(Math.round(kmBetween(WEXMOOR, { latitude, longitude }) * 1000)).toBe(300);
  });
  it("holds every report, with room about the outermost", () => {
    const spots = [WEXMOOR, { latitude: 51.4352, longitude: -1.6712 }, { latitude: 51.4298, longitude: -1.6701 }, { latitude: 51.4327, longitude: -1.6744 }];
    const ring = outlineOf(spots)!;
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    // (inside: a ray from each spot crosses the outline an odd number of times)
    const inside = (spot: { latitude: number; longitude: number }) => {
      let crossings = 0;
      for (let index = 0; index < ring.length - 1; index += 1) {
        const [[x1, y1], [x2, y2]] = [ring[index], ring[index + 1]];
        if (y1 > spot.latitude !== y2 > spot.latitude && spot.longitude < ((x2 - x1) * (spot.latitude - y1)) / (y2 - y1) + x1) crossings += 1;
      }
      return crossings % 2 === 1;
    };
    for (const spot of spots) expect(inside(spot)).toBe(true);
    expect(ring.length - 1).toBe(3);   // (the inner spot is no corner)
  });
});
