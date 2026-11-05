// The site's maps and what it promises about them (components/maps/news-map.tsx): wherever they are drawn, the map's
// own credit is left where it is, the news put beside the map, never over the foot of it; and the bubble that was
// pressed is moved clear of what sits along the map's edges. (Google's map and its look, which this file also held, were
// taken out on 5 November 2026.)
import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

describe("the map's own credit", () => {
  it("is never laid over: the news opens beside the map, which is made smaller, and the slider sits clear of its foot", async () => {
    const page = await readFile("src/components/maps/news-map.tsx", "utf8");
    expect(page).toContain('${showing ? "bottom-[58%] md:bottom-0 md:right-96" : "bottom-0"}');
    expect(page).toContain("const showing = open !== null || officialOn;");     // (a bubble's news, or the official list: either does)
    expect(page).toContain("absolute inset-x-0 bottom-9 z-[1000]");
    expect(page).toContain("absolute inset-x-0 bottom-[5.25rem] z-[1000]");   // (the time and the heat, above the slider)
    expect(page).toContain("{showing || replaying ? null : (");                 // (and not while either is open, nor in a replay)
    expect(page).toContain("{showing || !replaying || now === 0 ? null : (");   // (the replay's own bar, in the same place)
    // (Mapbox's logo and credit are on, and nothing hides them)
    const mapbox = await readFile("src/components/maps/mapbox-engine.ts", "utf8");
    expect(mapbox).toContain("attributionControl: true");
    const styles = await readFile("src/app/globals.css", "utf8");
    expect(styles).not.toMatch(/mapboxgl-ctrl/);
    expect(mapbox).not.toMatch(/mapboxgl-ctrl/);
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
