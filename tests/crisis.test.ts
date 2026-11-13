// The help line, shown under a search or what someone is writing when the words may be about thinking of suicide or of
// hurting themselves (lib/safety/crisis.ts; the owner, 13 November 2026), and never for the news's own uses of the word.
import { describe, expect, it } from "vitest";

import { CRISIS_LINE, mayNeedHelp } from "@/lib/safety/crisis";

describe("the help line", () => {
  it("is shown for words a person would use of themselves, in English and in Spanish", () => {
    for (const said of ["suicide", "I feel suicidal tonight", "I want to end my life", "thinking about killing myself", "self-harm", "how to stop cutting myself", "quiero morir", "pensando en el suicidio"]) {
      expect(mayNeedHelp(said), said).toBe(true);
    }
  });

  it("is not shown for the news's own uses of the word, nor for ordinary searches", () => {
    for (const said of ["suicide bombing in the market", "a suicide attack on the convoy", "suicide doors on a classic car", "road closures Wexmoor", "harmful algae in the lake"]) {
      expect(mayNeedHelp(said), said).toBe(false);
    }
    // (but a search that is both still gets it)
    expect(mayNeedHelp("suicide bombing; I want to die")).toBe(true);
  });

  it("is 988 in the United States, by call or by text", () => {
    expect([CRISIS_LINE.call, CRISIS_LINE.text]).toEqual(["988", "988"]);
  });
});
