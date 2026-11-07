// Automatic captions (lib/media/auto-captions.ts; the owner, 7 November 2026): what the speech-to-text heard, as words
// on a video, leaving out what it thinks is silence; and none asked for without a speech-to-text. Against a real
// (temporary) database; the speech-to-text itself is not called.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { queueCaptions, wordsFromSegments } = await import("@/lib/media/auto-captions");

describe("automatic captions", () => {
  it("are what was heard, at its times, at the foot, without what is likely silence", () => {
    expect(
      wordsFromSegments([
        { start: 0, end: 2.4, text: " The bridge is closed.", no_speech_prob: 0.02 },
        { start: 2.4, end: 3, text: " Thank you.", no_speech_prob: 0.9 },
        { start: 3.1, end: 5, text: " Use the ferry.", no_speech_prob: 0.1 },
      ]),
    ).toEqual([
      { at: 0, until: 2.4, text: "The bridge is closed.", top: false },
      { at: 3.1, until: 5, text: "Use the ferry.", top: false },
    ]);
    expect(wordsFromSegments([])).toBeNull();
  });

  it("are not asked for where there is no speech-to-text", async () => {
    const before = process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;
    expect(await queueCaptions("any-post")).toBe(false);
    if (before !== undefined) process.env.GROQ_API_KEY = before;
  });
});
