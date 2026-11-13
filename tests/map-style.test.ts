// The site's maps and what they promise (components/maps/news-map.tsx, the map redesign of 12 November 2026): wherever
// they are drawn, the map's own credit is left where it is and never laid over: the list is put under the map (beside it
// on a wide screen), which is made smaller, and what sits over the map keeps clear of its foot; and the mark that was
// touched is moved clear of the bars along the top, the buttons down the right and the list along the foot.
import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

describe("the map's own credit", () => {
  it("is never laid over: the list goes under the map, or beside it, which is made smaller, and the replay sits clear of its foot", async () => {
    const page = await readFile("src/components/maps/news-map.tsx", "utf8");
    expect(page).toContain("className={`absolute inset-x-0 top-0 ${mapBottom} md:bottom-0 md:right-96`}");   // (the map, above the list)
    expect(page).toContain("md:inset-y-0 md:left-auto md:right-0 md:h-auto md:w-96");                        // (the list beside it on a wide screen)
    expect(page).toContain('const mapBottom = { peek: "bottom-[5.5rem]", half: "bottom-1/2", full: "bottom-[82%]" }[sheet];');
    expect(page).toContain('const sheetHeight = { peek: "h-[5.5rem]", half: "h-1/2", full: "h-[82%]" }[sheet];');
    expect(page).toContain("absolute inset-x-0 bottom-9 z-[1000]");   // (the replay's bar)
    // (Mapbox's credit is on, and nothing hides it. Its logo is hidden, by the owner's choice of 13 November 2026, and
    // nothing else of Mapbox's is: globals.css, "Maps")
    const mapbox = await readFile("src/components/maps/mapbox-engine.ts", "utf8");
    expect(mapbox).toContain("attributionControl: true");
    const styles = await readFile("src/app/globals.css", "utf8");
    expect(styles.match(/\.mapboxgl-ctrl[\w-]*/g)).toEqual([".mapboxgl-ctrl-logo"]);
    expect(styles).toContain(".mapboxgl-ctrl-logo { display: none !important; }");
    expect(mapbox).not.toMatch(/mapboxgl-ctrl/);
  });
});

describe("the mark that was touched, when the list grows and the map is made smaller", () => {
  it("is moved clear of the bars along the top, the buttons down the right and the list along the foot, and only if need be", async () => {
    const { nudgeFor } = await import("@/components/maps/engine");
    expect(nudgeFor({ x: 200, y: 300 }, 390, 600)).toEqual({ x: 0, y: 0 });                  // already clear: left alone
    expect(nudgeFor({ x: 200, y: 560 }, 390, 600)).toEqual({ x: 0, y: 560 - (600 - 72) });   // under the start of the list: brought up
    expect(nudgeFor({ x: 10, y: 20 }, 390, 600)).toEqual({ x: 10 - 32, y: 20 - 152 });        // in the top corner: brought in
    expect(nudgeFor({ x: 380, y: 300 }, 390, 600)).toEqual({ x: 380 - (390 - 64), y: 0 });   // under the buttons: brought in
    expect(nudgeFor({ x: 200, y: 170 }, 390, 180)).toEqual({ x: 0, y: 170 - 90 });           // a map too small: to the middle
  });
});
