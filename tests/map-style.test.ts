// Google's map in Prosophic's look (lib/places/map-style.ts), and what the site promises about it. The rules that must hold:
// the look is a list Google accepts (each rule changes something), Google's own pins for businesses are off so that
// what is on the map is the news, cream and dark are two looks; and wherever the site's maps are drawn, the map's own
// credit is left where it is: the news is put beside the map, never over the foot of it (components/maps/news-map.tsx).
import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { mapBackground, mapStyle } from "@/lib/places/map-style";

describe("the look of Google's map", () => {
  it("is a list of rules Google reads, each of which changes something", () => {
    for (const dark of [false, true]) {
      const rules = mapStyle(dark);
      expect(rules.length).toBeGreaterThan(8);
      for (const rule of rules) {
        expect(rule.stylers.length, JSON.stringify(rule)).toBeGreaterThan(0);
        for (const styler of rule.stylers) expect(Object.keys(styler).every((key) => ["color", "visibility", "weight", "lightness", "saturation"].includes(key)), JSON.stringify(styler)).toBe(true);
      }
    }
  });

  it("leaves out Google's own pins for shops and businesses, and its transit lines", () => {
    const rules = mapStyle(false);
    const off = (featureType?: string, elementType?: string) => rules.some((rule) => rule.featureType === featureType && rule.elementType === elementType && rule.stylers.some((styler) => styler.visibility === "off"));
    expect(off("poi")).toBe(true);
    expect(off("transit")).toBe(true);
    expect(off(undefined, "labels.icon")).toBe(true);
  });

  it("is light, or dark when the reader chose dark", () => {
    expect(mapBackground(false)).not.toBe(mapBackground(true));
    expect(JSON.stringify(mapStyle(false))).not.toBe(JSON.stringify(mapStyle(true)));
  });
});

describe("the map's own credit", () => {
  it("is never laid over: the news opens beside the map, which is made smaller, and the slider sits clear of its foot", async () => {
    const page = await readFile("src/components/maps/news-map.tsx", "utf8");
    expect(page).toContain('${showing ? "bottom-[58%] md:bottom-0 md:right-96" : "bottom-0"}');
    expect(page).toContain("const showing = open !== null || officialOn;");     // (a bubble's news, or the official list: either does)
    expect(page).toContain("absolute inset-x-0 bottom-9 z-[1000]");
    expect(page).toContain("absolute inset-x-0 bottom-[5.25rem] z-[1000]");   // (the time and the heat, above the slider)
    expect(page).toContain("{showing || replaying ? null : (");                 // (and not while either is open, nor in a replay)
    expect(page).toContain("{open || !replaying || now === 0 ? null : (");      // (the replay's own bar, in the same place)
    const google = await readFile("src/components/maps/google.ts", "utf8");
    // (Google's own buttons are left out; its logo and credit cannot be, and nothing here tries)
    expect(google).toContain("disableDefaultUI: true");
    expect(google).not.toMatch(/gm-style-cc|gmnoprint|gm-style a/);   // (no style or code that reaches into Google's credit)
    // (nor Mapbox's: its logo and credit are on, and nothing hides them)
    const mapbox = await readFile("src/components/maps/mapbox-engine.ts", "utf8");
    expect(mapbox).toContain("attributionControl: true");
    const styles = await readFile("src/app/globals.css", "utf8");
    expect(styles).not.toMatch(/mapboxgl-ctrl/);
    expect(mapbox).not.toMatch(/mapboxgl-ctrl/);
  });
});

describe("a Google map taken away", () => {
  it("takes only itself: each map is in a box of its own, so a second one opened in the same place is left drawn", async () => {
    const google = await readFile("src/components/maps/google.ts", "utf8");
    expect(google).toContain("new maps.Map(inner,");
    expect(google).toContain("inner.remove();");
    expect(google).not.toContain("element.replaceChildren");
  });
});

describe("the bubble that was pressed, when the news opens and the map is made smaller", () => {
  it("is moved clear of the place names along the top and of the slider and credit along the foot, and only if need be", async () => {
    const { nudgeFor } = await import("@/components/maps/engine");
    expect(nudgeFor({ x: 200, y: 150 }, 390, 301)).toEqual({ x: 0, y: 0 });                 // already clear: left alone
    expect(nudgeFor({ x: 200, y: 229 }, 390, 301)).toEqual({ x: 0, y: 229 - (301 - 150) }); // under the slider: brought up
    expect(nudgeFor({ x: 10, y: 20 }, 390, 301)).toEqual({ x: 10 - 48, y: 20 - 72 });        // in the top corner: brought in
    expect(nudgeFor({ x: 200, y: 170 }, 390, 180)).toEqual({ x: 0, y: 170 - 90 });          // a map too small: to the middle
  });
});
