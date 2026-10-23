// The Mapbox map (src/components/maps/mapbox-engine.ts), against a stand-in for Mapbox's own (no browser, no account).
// The rules that must hold: the map is flat and never turned or tilted; when it cannot be had (any failure before its
// style has come, or a style that does not come at all) the opening fails and leaves no map behind; once it is up, a
// token Mapbox refuses tells the page, once, whether Mapbox says so by an answer (401, 403) or only in words (its own
// check of the token); anything else (a tile that did not come) is only written down; and the heat is a layer Mapbox
// accepts, with the free map's reach and its fading.
import { createRequire } from "node:module";

import { afterEach, describe, expect, it, vi } from "vitest";

/** Mapbox's own checker of styles (it ships with Mapbox's code), as Mapbox runs it on a layer it is given. */
const { validate } = createRequire(import.meta.url)("mapbox-gl/dist/style-spec/index.cjs") as { validate(style: unknown): { message: string }[] };

type Handler = (event: unknown) => void;

const made: StandIn[] = [];
class StandIn {
  handlers = new Map<string, Set<Handler>>();
  layers: Record<string, unknown>[] = [];
  removed = false;
  touchZoomRotate = { disableRotation: vi.fn() };
  keyboard = { disableRotation: vi.fn() };
  constructor(public options: Record<string, unknown>) {
    made.push(this);
  }
  on(type: string, handler: Handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(handler);
  }
  once(type: string, handler: Handler) {
    const one: Handler = (event) => {
      this.handlers.get(type)?.delete(one);
      handler(event);
    };
    this.on(type, one);
  }
  fire(type: string, event: unknown = {}) {
    for (const handler of [...(this.handlers.get(type) ?? [])]) handler(event);
  }
  remove() {
    this.removed = true;
  }
  addSource() {}
  addLayer(layer: Record<string, unknown>) {
    this.layers.push(layer);
  }
  getSource() {
    return { setData() {} };
  }
}
vi.mock("mapbox-gl", () => ({ default: { Map: StandIn, Marker: class {}, accessToken: "" } }));

const { openMapboxMap } = await import("@/components/maps/mapbox-engine");
const { HEAT_GONE_AT, HEAT_REACH } = await import("@/components/maps/leaflet-heat");

const events = () => ({ moved: vi.fn(), pressed: vi.fn(), failed: vi.fn() });
const box = {} as HTMLElement;
const latest = async () => {
  // (the map is made once Mapbox's code has come)
  await vi.waitFor(() => expect(made.length).toBeGreaterThan(0));
  return made.at(-1)!;
};
const up = async (told = events()) => {
  const opening = openMapboxMap(box, told);
  const map = await latest();
  map.fire("style.load");
  map.fire("load");
  await opening;
  return { map, told };
};
const refused = (status: number) => ({ error: Object.assign(new Error(`Mapbox said ${status}`), { status }) });

afterEach(() => {
  made.length = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the Mapbox map", () => {
  it("is flat, with Mapbox's credit, sends no performance figures, and is never turned or tilted", async () => {
    const { map } = await up();
    expect(map.options).toMatchObject({ projection: "mercator", attributionControl: true, performanceMetricsCollection: false, dragRotate: false, pitchWithRotate: false, touchPitch: false });
    expect(map.touchZoomRotate.disableRotation).toHaveBeenCalled();
    expect(map.keyboard.disableRotation).toHaveBeenCalled();
  });

  it("fails to open, and leaves no map, when its style cannot be had, whatever went wrong", async () => {
    for (const failure of [refused(401), refused(429), refused(503), { error: new Error("Failed to fetch https://api.mapbox.com/styles/v1/x") }]) {
      made.length = 0;
      const opening = openMapboxMap(box, events());
      const map = await latest();
      map.fire("error", failure);
      await expect(opening).rejects.toThrow();
      expect(map.removed).toBe(true);
    }
  });

  it("fails to open when its style does not come at all", async () => {
    vi.useFakeTimers();
    const opening = openMapboxMap(box, events());
    const failing = expect(opening).rejects.toThrow(/did not come/);
    const map = await latest();
    await vi.advanceTimersByTimeAsync(30_000);
    await failing;
    expect(map.removed).toBe(true);
  });

  it("once up, tells the page once when Mapbox refuses the token, by an answer or only in words", async () => {
    for (const refusal of [refused(401), refused(403), { error: new Error("A valid Mapbox access token is required to use Mapbox GL JS.") }]) {
      made.length = 0;
      const { map, told } = await up();
      map.fire("error", refusal);
      map.fire("error", refusal);
      expect(told.failed).toHaveBeenCalledTimes(1);
      expect(map.removed).toBe(false);
    }
  });

  it("once up, only writes down what else goes wrong (a tile that did not come)", async () => {
    const written = vi.spyOn(console, "error").mockImplementation(() => {});
    const { map, told } = await up();
    map.fire("error", refused(404));
    map.fire("error", { error: new Error("Failed to fetch a tile") });
    expect(told.failed).not.toHaveBeenCalled();
    expect(written).toHaveBeenCalledTimes(2);
  });

  it("draws the heat as a layer Mapbox accepts, as far-reaching as the free map's and gone by the same zoom", async () => {
    const { map } = await up();
    const heat = map.layers.find((layer) => layer.type === "heatmap")!;
    const style = { version: 8, sources: { heat: { type: "geojson", data: { type: "FeatureCollection", features: [] } } }, layers: [heat] };
    expect(validate(style)).toEqual([]);
    expect((heat.paint as Record<string, unknown>)["heatmap-radius"]).toBe(HEAT_REACH);
    // (Mapbox's zooms are one less for the same view)
    expect(heat.maxzoom).toBe(HEAT_GONE_AT - 1);
  });
});
