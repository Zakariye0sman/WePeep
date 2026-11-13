// Which way the camera faced (components/camera/heading.ts; the owner, 13 November 2026: "camera-direction cones"), from
// how a phone says it is turned, and the cone an event's map draws from it (lib/places/map-clusters.ts, coneOf).
import { describe, expect, it } from "vitest";

import { headingOf } from "@/components/camera/heading";
import { CONE_HALF_ANGLE, CONE_REACH_M, coneOf } from "@/lib/places/map-clusters";

const upright = { beta: 90, gamma: 0, absolute: true };

describe("the camera's bearing", () => {
  it("is where the back of a phone held upright points: north, east, south, west", () => {
    expect(headingOf({ alpha: 0, ...upright })).toBe(0);
    expect(headingOf({ alpha: 270, ...upright })).toBe(90);
    expect(headingOf({ alpha: 180, ...upright })).toBe(180);
    expect(headingOf({ alpha: 90, ...upright })).toBe(270);
    // (tipped back a little, as a phone held up to film is, it still faces the same way)
    expect(headingOf({ alpha: 270, beta: 70, gamma: 0, absolute: true })).toBe(90);
  });

  it("is none for a phone held flat (its camera faces the ground), or a turn not tied to north", () => {
    expect(headingOf({ alpha: 30, beta: 0, gamma: 0, absolute: true })).toBeNull();
    expect(headingOf({ alpha: 0, ...upright, absolute: false })).toBeNull();
    expect(headingOf({ alpha: null, beta: null, gamma: null })).toBeNull();
  });

  it("is an iPhone's own bearing while it is held up, and none flat", () => {
    expect(headingOf({ alpha: 12, beta: 80, gamma: 0, webkitCompassHeading: 123.4 })).toBe(123);
    expect(headingOf({ alpha: 12, beta: 80, gamma: 0, webkitCompassHeading: 359.7 })).toBe(0);
    expect(headingOf({ alpha: 12, beta: 5, gamma: 0, webkitCompassHeading: 123 })).toBeNull();
  });
});

describe("a cone on an event's map", () => {
  const apex = { latitude: 44.95, longitude: -93.09 };
  const metresTo = (point: [number, number]) => Math.hypot((point[1] - apex.latitude) * 111_320, (point[0] - apex.longitude) * 111_320 * Math.cos((apex.latitude * Math.PI) / 180));

  it("starts where the report is shown and opens the way it was filmed, closed", () => {
    const ring = coneOf(apex, 90);
    expect(ring[0]).toEqual([apex.longitude, apex.latitude]);
    expect(ring.at(-1)).toEqual(ring[0]);
    // (its far edge is CONE_REACH_M away, and all of it to the east)
    for (const point of ring.slice(1, -1)) {
      expect(Math.abs(metresTo(point) - CONE_REACH_M)).toBeLessThan(1);
      expect(point[0]).toBeGreaterThan(apex.longitude);
    }
    // (as wide as it says: the first and last of its edge CONE_HALF_ANGLE either side of east)
    const bearing = (point: [number, number]) => (Math.atan2((point[0] - apex.longitude) * Math.cos((apex.latitude * Math.PI) / 180), point[1] - apex.latitude) * 180) / Math.PI;
    expect(bearing(ring[1])).toBeCloseTo(90 - CONE_HALF_ANGLE, 0);
    expect(bearing(ring.at(-2)!)).toBeCloseTo(90 + CONE_HALF_ANGLE, 0);
  });

  it("faces north across north, whichever side of it the bearing is", () => {
    const ring = coneOf(apex, 350);
    for (const point of ring.slice(1, -1)) expect(point[1]).toBeGreaterThan(apex.latitude);
  });
});
