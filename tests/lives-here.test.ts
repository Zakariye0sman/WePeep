// "Lives here" (lib/posts/lives-here.ts; the owner, 13 November 2026: "only by choice, never more precise than the
// neighbourhood"): said on a report from its reporter's own place when they chose it; never on an anonymous post, a
// reply, a teen's post, or a report from anywhere else.
import { describe, expect, it } from "vitest";

import { livesHere } from "@/lib/posts/lives-here";

const author = { livesHere: true, homeLocationId: "wexmoor", teen: false };
const report = { anonymous: false, parentId: null, locationId: "wexmoor", author };

describe("lives here", () => {
  it("is said on a report from the place its reporter chose to say they live in", () => {
    expect(livesHere(report)).toBe(true);
  });

  it("is never said unless chosen, nor anonymously, nor on a reply, nor for a teen, nor from another place", () => {
    expect(livesHere({ ...report, author: { ...author, livesHere: false } })).toBe(false);
    expect(livesHere({ ...report, anonymous: true })).toBe(false);
    expect(livesHere({ ...report, parentId: "p1" })).toBe(false);
    expect(livesHere({ ...report, author: { ...author, teen: true } })).toBe(false);
    expect(livesHere({ ...report, locationId: "holloway" })).toBe(false);
    expect(livesHere({ ...report, locationId: null })).toBe(false);
  });
});
