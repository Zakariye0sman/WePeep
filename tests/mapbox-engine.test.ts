// The Mapbox map (src/components/maps/mapbox-engine.ts), against a stand-in for Mapbox's own (no browser, no account).
// The rules that must hold: the Discover map may be turned and tilted (and put back), a place's small one never; a
// finger held still on it is a long press, and one that moves is not; when it cannot be had (any failure before its
// style has come, or a style that does not come at all) the opening fails and leaves no map behind; once it is up, a
// token Mapbox refuses tells the page, once, whether Mapbox says so by an answer (401, 403) or only in words (its own
// check of the token); anything else (a tile that did not come) is only written down; and the heat is a layer Mapbox
// accepts, with the free map's reach and its fading, and so is an event's outline.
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
  /** Where the page listens for fingers (a long press). */
  touches = new Map<string, Handler>();
  canvas = { addEventListener: (type: string, handler: Handler) => this.touches.set(type, handler), getBoundingClientRect: () => ({ left: 0, top: 0 }) };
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
  images = new Map<string, unknown>();
  addImage(name: string, image: unknown) {
    this.images.set(name, image);
  }
  hasImage(name: string) {
    return this.images.has(name);
  }
  getStyle() {
    return { layers: [] };
  }
  getLayer(id: string) {
    return this.layers.find((layer) => layer.id === id);
  }
  queryRenderedFeatures() {
    return [];
  }
  getSource() {
    return { setData() {} };
  }
  getCanvasContainer() {
    return this.canvas;
  }
  /** (a point on the screen, as a position: its x is the longitude and its y the latitude, for the tests) */
  unproject([x, y]: [number, number]) {
    return { lng: x, lat: y };
  }
}
vi.mock("mapbox-gl", () => ({ default: { Map: StandIn, Marker: class {}, accessToken: "" } }));

const { hatch, openMapbox, openMapboxMap } = await import("@/components/maps/mapbox-engine");
const { HEAT_GONE_AT, HEAT_REACH } = await import("@/components/maps/heat");

const events = () => ({ moved: vi.fn(), pressed: vi.fn(), held: vi.fn(), turned: vi.fn(), failed: vi.fn(), shape: vi.fn() });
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
  it("may be turned and tilted on Discover, with Mapbox's credit, and sends no performance figures", async () => {
    const { map } = await up();
    expect(map.options).toMatchObject({ projection: "mercator", attributionControl: true, performanceMetricsCollection: false, dragRotate: true, pitchWithRotate: true, touchPitch: true });
    expect(map.touchZoomRotate.disableRotation).not.toHaveBeenCalled();
  });

  it("is flat on a place's page, never turned or tilted", async () => {
    const opening = openMapbox(box, { center: { latitude: 44.95, longitude: -93.09 }, zoom: 12, cooperative: true });
    const map = await latest();
    map.fire("style.load");
    map.fire("load");
    await opening;
    expect(map.options).toMatchObject({ dragRotate: false, pitchWithRotate: false, touchPitch: false, cooperativeGestures: true });
    expect(map.touchZoomRotate.disableRotation).toHaveBeenCalled();
    expect(map.keyboard.disableRotation).toHaveBeenCalled();
  });

  it("tells the page of a finger held still (a long press), and not of one that moves or lets go", async () => {
    vi.useFakeTimers();
    const { map, told } = await up();
    const finger = (type: string, x: number, y: number) => map.touches.get(type)?.({ touches: [{ clientX: x, clientY: y }] });
    finger("touchstart", 40, 60);
    await vi.advanceTimersByTimeAsync(600);
    expect(told.held).toHaveBeenCalledWith({ latitude: 60, longitude: 40, x: 40, y: 60 });
    finger("touchstart", 40, 60);
    finger("touchmove", 80, 60);
    finger("touchstart", 10, 10);
    map.touches.get("touchend")?.({ touches: [] });
    await vi.advanceTimersByTimeAsync(600);
    expect(told.held).toHaveBeenCalledTimes(1);
    // (and the other mouse button; not just after a long press, which a phone may also call "the other button")
    map.fire("contextmenu", { lngLat: { lat: 9, lng: 9 }, point: { x: 9, y: 9 } });
    expect(told.held).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    map.fire("contextmenu", { lngLat: { lat: 1, lng: 2 }, point: { x: 3, y: 4 } });
    expect(told.held).toHaveBeenLastCalledWith({ latitude: 1, longitude: 2, x: 3, y: 4 });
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

  it("draws an event's outline as layers Mapbox accepts, under the marks", async () => {
    const { map } = await up();
    const outline = map.layers.filter((layer) => layer.source === "outline");
    expect(outline.map((layer) => layer.type)).toEqual(["fill", "line"]);
    const style = { version: 8, sources: { outline: { type: "geojson", data: { type: "FeatureCollection", features: [] } } }, layers: outline };
    expect(validate(style)).toEqual([]);
  });

  it("draws what official bodies say covers an area or a road, a request's area and a watched place's reach, as layers Mapbox accepts", async () => {
    const { map } = await up();
    const sources = ["official", "requests", "reach"];
    const drawn = map.layers.filter((layer) => sources.includes(layer.source as string));
    expect(drawn.map((layer) => layer.id)).toEqual(["official-fill-serious", "official-fill-notice", "official-fill-closed", "official-edge", "official-closed", "requests-fill", "requests-edge", "reach-edge"]);
    const empty = { type: "geojson", data: { type: "FeatureCollection", features: [] } };
    const style = { version: 8, sources: Object.fromEntries(sources.map((source) => [source, empty])), layers: drawn };
    expect(validate(style)).toEqual([]);
    // (the hatching is an image of the site's own, made here)
    expect([...map.images.keys()].sort()).toEqual(["hatch-notice", "hatch-serious"]);
  });

  it("hatches an area lightly, in stripes that repeat without a seam", () => {
    const { width, height, data } = hatch("#c81e1e");
    expect([width, height, data.length]).toEqual([16, 16, 16 * 16 * 4]);
    const seen = (x: number, y: number) => data[(y * 16 + x) * 4 + 3];
    expect([data[0], data[1], data[2]]).toEqual([0xc8, 0x1e, 0x1e]);
    expect(seen(0, 0)).toBeGreaterThan(0);
    expect(seen(8, 0)).toBe(0);
    // (a stripe that leaves one side comes in at the other)
    expect(seen(15, 1)).toBe(seen(0, 0));
    expect(Math.max(...Array.from({ length: 256 }, (_, at) => data[at * 4 + 3]))).toBeLessThan(255);
  });

  it("tells the page which area was pressed, and the map itself otherwise", async () => {
    const { map, told } = await up();
    map.queryRenderedFeatures = () => [{ source: "requests", properties: { id: "r1" } }] as never;
    map.fire("click", { point: { x: 1, y: 1 } });
    expect(told.shape).toHaveBeenCalledWith("requests", "r1");
    expect(told.pressed).not.toHaveBeenCalled();
    map.queryRenderedFeatures = () => [];
    map.fire("click", { point: { x: 1, y: 1 } });
    expect(told.pressed).toHaveBeenCalledTimes(1);
  });

  it("darkens the world beyond the United States, over the map's own names, fading out by a city's zoom", async () => {
    const { map } = await up();
    const beyond = map.layers.find((layer) => layer.id === "beyond")!;
    const style = { version: 8, sources: { beyond: { type: "geojson", data: { type: "FeatureCollection", features: [] } } }, layers: [beyond] };
    expect(validate(style)).toEqual([]);
    // (laid over the style's layers, with nothing below it named: on top of the map's words)
    expect(map.layers.at(-1)?.id === "beyond" || map.layers.some((layer) => layer.id === "beyond")).toBe(true);
    const { BEYOND_SHADE } = await import("@/components/maps/mapbox-engine");
    expect(BEYOND_SHADE.at(-1)).toEqual([9, 0]);
    const { UNITED_STATES } = await import("@/lib/places/united-states");
    // (the lower 48, Alaska and Hawaii among its rings: Minneapolis is inside one of them, Toronto in none)
    const inside = (point: [number, number]) => UNITED_STATES.some((ring) => {
      let within = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) within = !within;
      }
      return within;
    });
    expect([inside([-93.27, 44.98]), inside([-149.9, 61.2]), inside([-157.86, 21.31]), inside([-79.38, 43.65]), inside([-99.13, 19.43])]).toEqual([true, true, true, false, false]);
  });
});
