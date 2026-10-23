// Before each test: the counts the server keeps in its memory start from nothing (lib/moderation/limits.ts: how much one person
// has done in the last minute or hour; lib/notifications/live.ts: who has a page open). A test posts in a second what a person posts
// in a day, as the same few people, and one test's posting must not be another test's flood. The limits themselves are
// not loosened for tests: the tests of them (tests/people.test.ts) run against the real numbers.
import { beforeEach } from "vitest";

import { resetLimits } from "@/lib/moderation/limits";
import { resetLive } from "@/lib/notifications/live";

beforeEach(() => {
  resetLimits();
  resetLive();
});
