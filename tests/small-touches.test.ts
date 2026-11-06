// Small things other apps have (the owner, 5 November 2026): how long a long post takes to read, and the speeds a video
// steps through. No database.
import { describe, expect, it } from "vitest";

import { LONG_READ_FROM, readingTime } from "@/lib/site/format";
import { SPEEDS, nextSpeed, speedWord } from "@/components/media/speed";

describe("reading time", () => {
  it("is said only of a long post, in whole minutes at 220 words a minute, never under one", () => {
    expect(readingTime("Short.")).toBeNull();
    expect(readingTime("x".repeat(LONG_READ_FROM - 1))).toBeNull();
    expect(readingTime("word ".repeat(150))).toBe("1 min read");   // (750 characters, 150 words)
    expect(readingTime("word ".repeat(880))).toBe("4 min read");
    expect(readingTime("x".repeat(LONG_READ_FROM))).toBe("1 min read");   // (one long word)
  });
});

describe("a video's speed", () => {
  it("steps through the same choices as the clips, back round to normal", () => {
    let speed = 1;
    const seen = [speed];
    for (let step = 0; step < SPEEDS.length; step += 1) seen.push((speed = nextSpeed(speed)));
    expect(seen).toEqual([1, 1.5, 2, 0.5, 1]);
    expect(speedWord(1.5)).toBe("1.5×");
  });
});
