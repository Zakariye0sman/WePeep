// The camera's numbers (lib/media/camera.ts). The rules that must hold: the picture is asked for the long way round, so
// that a phone held upright is given the whole of it and not a strip cut from its middle; zoom stays within what the
// camera can do, whatever numbers the camera counts in; and two quick taps are told from a pinch, a hold or a slide.
import { describe, expect, it } from "vitest";

import { EDGE_SLIP, LOCK_DISTANCE, PICTURE_ZOOM, cameraAsk, clampZoom, clockOf, isDoubleTap, isTap, middleOf, pinched, slidOff, stepZoom, zoomLabel, zoomRangeOf, type ZoomRange } from "@/lib/media/camera";

const phone: ZoomRange = { min: 1, max: 8, step: 0.1, unit: 1, native: true };

describe("what is asked of the camera", () => {
  it("asks for the side named, with sound, and for a picture wider than it is tall", () => {
    for (const facing of ["user", "environment"] as const) {
      const ask = cameraAsk(facing);
      const video = ask.video as { facingMode: unknown; width: { ideal: number }; height: { ideal: number } };
      expect(ask.audio).toBe(true);
      expect(video.facingMode).toEqual({ ideal: facing });   // (asked for, not demanded: a device with one camera still opens)
      expect(video.width.ideal).toBeGreaterThan(video.height.ideal);
    }
  });
});

describe("how far a camera zooms", () => {
  it("is read from what the camera says, and '1×' is where the camera stood when it was opened", () => {
    expect(zoomRangeOf({ zoom: { min: 1, max: 8, step: 0.1 } }, 1)).toEqual(phone);
    // a camera that counts in its own numbers
    expect(zoomRangeOf({ zoom: { min: 100, max: 400, step: 1 } }, 100)).toEqual({ min: 100, max: 400, step: 1, unit: 100, native: true });
    // one that can also go wider than it starts
    expect(zoomRangeOf({ zoom: { min: 0.6, max: 10 } }, 1)).toEqual({ min: 0.6, max: 10, step: 0, unit: 1, native: true });
    // where it stands is not known, or makes no sense: the least it can do is "1×"
    expect(zoomRangeOf({ zoom: { min: 2, max: 6 } }, undefined)?.unit).toBe(2);
    expect(zoomRangeOf({ zoom: { min: 2, max: 6 } }, 40)?.unit).toBe(2);
  });

  it("is nothing when the camera has no zoom, or says something that cannot be used", () => {
    for (const said of [undefined, null, {}, { zoom: true }, { zoom: {} }, { zoom: { min: 1, max: 1 } }, { zoom: { min: 3, max: 1 } }, { zoom: { min: "1", max: "4" } }, { zoom: { min: 0, max: Infinity } }]) {
      expect(zoomRangeOf(said, 1), JSON.stringify(said)).toBeNull();
    }
    expect(zoomRangeOf({ zoom: { min: 0, max: 10 } }, 0)).toBeNull();   // (nothing to call "1×")
  });

  it("stays within the range, on the camera's own steps", () => {
    expect([clampZoom(0.2, phone), clampZoom(1.26, phone), clampZoom(99, phone), clampZoom(Number.NaN, phone)]).toEqual([1, 1.3, 8, 1]);
    expect([clampZoom(0.5, PICTURE_ZOOM), clampZoom(2.345, PICTURE_ZOOM), clampZoom(9, PICTURE_ZOOM)]).toEqual([1, 2.345, 4]);
  });

  it("follows a pinch: fingers twice as far apart is twice as close, and it stops at the ends", () => {
    expect(pinched(1, 100, 200, phone)).toBe(2);
    expect(pinched(4, 300, 150, phone)).toBe(2);
    expect(pinched(2, 100, 5000, phone)).toBe(8);
    expect(pinched(2, 100, 1, phone)).toBe(1);
    expect(pinched(2, 0, 200, phone)).toBe(2);   // (two fingers in the same spot: nothing to measure by)
    expect(pinched(150, 100, 200, { min: 100, max: 400, step: 1, unit: 100, native: true })).toBe(300);
  });

  it("moves by halves with the buttons, to the ends of the range and no further", () => {
    const up = (zoom: number, range: ZoomRange) => stepZoom(zoom, 1, range);
    const down = (zoom: number, range: ZoomRange) => stepZoom(zoom, -1, range);
    expect([up(1, phone), up(1.5, phone), up(1.3, phone), up(7.8, phone), up(8, phone)]).toEqual([1.5, 2, 1.5, 8, 8]);
    expect([down(2, phone), down(1.3, phone), down(1, phone)]).toEqual([1.5, 1, 1]);
    expect([up(1, PICTURE_ZOOM), up(3.7, PICTURE_ZOOM), up(4, PICTURE_ZOOM), down(1, PICTURE_ZOOM)]).toEqual([1.5, 4, 4, 1]);
    // in a camera's own numbers, and below where it started
    const own: ZoomRange = { min: 60, max: 400, step: 1, unit: 100, native: true };
    expect([up(100, own), down(100, own), down(60, own), up(60, own)]).toEqual([150, 60, 60, 100]);
    // a camera whose own steps are whole numbers still moves, both ways
    const whole: ZoomRange = { min: 1, max: 4, step: 1, unit: 1, native: true };
    expect([up(1, whole), up(2, whole), down(2, whole), down(3, whole), up(4, whole)]).toEqual([2, 3, 1, 2, 4]);
  });

  it("is shown as a number of times", () => {
    expect([zoomLabel(1, phone), zoomLabel(2.5, phone), zoomLabel(1.26, phone), zoomLabel(8, phone)]).toEqual(["1×", "2.5×", "1.3×", "8×"]);
    expect(zoomLabel(250, { min: 100, max: 400, step: 1, unit: 100, native: true })).toBe("2.5×");
    expect(zoomLabel(0.6, { min: 0.6, max: 10, step: 0, unit: 1, native: true })).toBe("0.6×");
  });

  it("keeps the middle of an enlarged picture, in the picture's own shape", () => {
    expect(middleOf(720, 1280, 1)).toEqual({ x: 0, y: 0, width: 720, height: 1280 });
    expect(middleOf(720, 1280, 2)).toEqual({ x: 180, y: 320, width: 360, height: 640 });
    expect(middleOf(1280, 720, 4)).toEqual({ x: 480, y: 270, width: 320, height: 180 });
    expect(middleOf(720, 1280, 0.5)).toEqual({ x: 0, y: 0, width: 720, height: 1280 });   // (never more than there is)
  });
});

describe("fingers on the picture", () => {
  const at = (ms: number, x = 100, y = 300) => ({ at: ms, x, y });

  it("takes a quick touch in one place for a tap, and a hold or a slide for something else", () => {
    expect(isTap(at(0), at(120))).toBe(true);
    expect(isTap(at(0), at(120, 108, 306))).toBe(true);   // (a finger is not a pin)
    expect(isTap(at(0), at(700))).toBe(false);
    expect(isTap(at(0), at(120, 180, 300))).toBe(false);
  });

  it("takes two taps for a double tap only when they are close in time and in place", () => {
    expect(isDoubleTap(at(100), at(320))).toBe(true);
    expect(isDoubleTap(at(100), at(320, 130, 310))).toBe(true);
    expect(isDoubleTap(at(100), at(900))).toBe(false);
    expect(isDoubleTap(at(100), at(320, 300, 600))).toBe(false);
  });
});

describe("the button that takes a clip", () => {
  it("keeps a recording going by itself once the holding finger has moved off, in any direction", () => {
    const down = { x: 200, y: 700 };
    expect(slidOff(down, { x: 205, y: 690 })).toBe(false);   // (a thumb is never quite still)
    expect(slidOff(down, { x: 200, y: 700 - LOCK_DISTANCE })).toBe(true);   // up, towards the lock
    expect(slidOff(down, { x: 200 + LOCK_DISTANCE, y: 700 })).toBe(true);   // or to the side
  });

  it("does so as soon as the finger is off the button itself, when it went down near the button's edge", () => {
    const button = { x: 200, y: 700, radius: 40 };
    const nearEdge = { x: 200, y: 700 - 34 };
    expect(slidOff(nearEdge, { x: 200, y: 700 - 40 - EDGE_SLIP + 2 }, button)).toBe(false);   // (on its edge still)
    expect(slidOff(nearEdge, { x: 200, y: 700 - 40 - EDGE_SLIP - 2 }, button)).toBe(true);   // off it: 16 pixels moved
    expect(slidOff({ x: 200, y: 700 }, { x: 205, y: 690 }, button)).toBe(false);   // (a thumb wobbling in the middle)
  });

  it("shows the time recorded as a clock, never what is left", () => {
    expect(clockOf(0)).toBe("0:00");
    expect(clockOf(7.9)).toBe("0:07");
    expect(clockOf(62)).toBe("1:02");
    expect(clockOf(119.99)).toBe("1:59");
    expect(clockOf(-1)).toBe("0:00");
  });
});
