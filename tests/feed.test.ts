// A feed of videos, in numbers (lib/clips/feed.ts): which one is in front of the reader, and which one an arrow key goes
// to. The rules that must hold: one video plays at a time, the one most on the screen, and none when none is mostly
// there; and an arrow goes to the next video that way, never to the one already in the middle.
import { describe, expect, it } from "vitest";

import { IN_FRONT, inFront, videoToward } from "@/lib/clips/feed";

describe("the video in front of the reader", () => {
  it("is the one most on the screen, when enough of it is", () => {
    expect(inFront([0, 1, 0.2])).toBe(1);
    expect(inFront([0.7, 0.9])).toBe(1);
    expect(inFront([0.9, 0.7])).toBe(0);
    expect(inFront([IN_FRONT, 0])).toBe(0);
  });

  it("is none when no video is mostly on the screen, or there are none", () => {
    expect(inFront([0.3, 0.5, 0])).toBe(-1);
    expect(inFront([])).toBe(-1);
  });

  it("is the first of two that are equally there (one plays, never two)", () => {
    expect(inFront([1, 1])).toBe(0);
  });
});

describe("where an arrow key goes", () => {
  // three videos down a page, by where their middles are on a screen 800 tall (its middle: 400)
  const above = -300, middle = 400, below = 1100;

  it("is the next video down, and the one before going up, never the one already in the middle", () => {
    expect(videoToward([above, middle, below], 400, true)).toBe(2);
    expect(videoToward([above, middle, below], 400, false)).toBe(0);
    expect(videoToward([above, middle + 10, below], 400, true)).toBe(2);   // (near enough the middle to be the one being watched)
  });

  it("is the nearest that way when several are", () => {
    expect(videoToward([500, 900, 1300], 400, true)).toBe(0);
    expect(videoToward([-900, -500, -100], 400, false)).toBe(2);
  });

  it("goes from the video in front of the reader, wherever on the screen it sits", () => {
    // the second of three is the one playing, a little above the middle: up is the first, not the second again
    expect(videoToward([-200, 360, 1000], 400, false, 1)).toBe(0);
    expect(videoToward([-200, 360, 1000], 400, true, 1)).toBe(2);
    // and from the last one there is nothing further down, nor from the first further up
    expect(videoToward([-200, 360, 1000], 400, true, 2)).toBe(-1);
    expect(videoToward([-200, 360, 1000], 400, false, 0)).toBe(-1);
  });

  it("is none when there is no video that way: the page then scrolls as it always does", () => {
    expect(videoToward([above, middle], 400, true)).toBe(-1);
    expect(videoToward([middle, below], 400, false)).toBe(-1);
    expect(videoToward([], 400, true)).toBe(-1);
  });
});
