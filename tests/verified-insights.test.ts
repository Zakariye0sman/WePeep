// Check marks and Insights (lib/accounts/verified.ts, lib/posts/insights.ts; 17 October 2026), against a real (temporary) database.
// What must hold: a check mark is given as what an account was confirmed to be, and taken away by nothing written, or
// by its owner's new display name (not by the same name saved again); a post's numbers are its author's only; cards
// seen count once each a report, never the author's own looking, never a post taken down; a reply has no Insights. The
// people and posts are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { renamed, setVerified } = await import("@/lib/accounts/verified");
const { countSeen, insightsFor } = await import("@/lib/posts/insights");
const { countView } = await import("@/lib/clips");
const { createPost } = await import("@/lib/posts/create");
const { resetLimits } = await import("@/lib/moderation/limits");
const { toggleLike } = await import("@/lib/posts/votes");

let made = 0;
const person = async (name: string, displayName: string | null = null) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName }, select: { id: true } })).id;
const markOf = async (id: string) => db.user.findUniqueOrThrow({ where: { id }, select: { verifiedAs: true, verifiedAt: true } });

describe("a check mark", () => {
  it("is given as what the account was confirmed to be, and taken away by nothing written", async () => {
    const paper = await person("paper", "The Riverside Post");
    expect(await setVerified(paper, "  Local   newspaper ")).toBe("Local newspaper");
    expect(await markOf(paper)).toMatchObject({ verifiedAs: "Local newspaper", verifiedAt: expect.any(Date) });
    expect(await setVerified(paper, "")).toBeNull();
    expect(await markOf(paper)).toEqual({ verifiedAs: null, verifiedAt: null });
  });

  it("goes with a new display name, not with the same one saved again", async () => {
    const reporter = await person("reporter", "Jo Banks");
    await setVerified(reporter, "Reporter at the Riverside Post");
    expect(await renamed(reporter, "Jo Banks")).toBe(false);
    expect((await markOf(reporter)).verifiedAs).toBe("Reporter at the Riverside Post");
    expect(await renamed(reporter, "The Real Jo")).toBe(true);
    expect(await markOf(reporter)).toEqual({ verifiedAs: null, verifiedAt: null });
  });
});

describe("Insights", () => {
  let author = "";
  let reader = "";
  let post = "";
  beforeAll(async () => {
    resetLimits();
    author = await person("author");
    reader = await person("reader");
    post = (await createPost(author, { type: "REPORT", headline: "Market moved", body: "The Saturday market has moved to the car park." })).id;
  });

  it("count cards seen once each a report, opened and liked, never the author's own looking", async () => {
    expect(await countSeen([post, post, "not a real id!"], reader, reader)).toBe(1);
    expect(await countSeen([post], author, author)).toBe(0);
    expect(await countSeen([post], null, "203.0.113.9")).toBe(1);   // (someone not signed in, held to the brake by connection)
    expect(await countView(post, reader)).toBe(1);
    expect(await countView(post, author)).toBe(1);   // (its author: not counted)
    await toggleLike(reader, post);
    expect(await insightsFor(post, author)).toMatchObject({ clip: false, opened: 1, seen: 2, likes: 1, replies: 0, reposts: 0, quotes: 0 });
  });

  it("are the author's only; a reply has none; a post taken down neither counts nor shows them", async () => {
    expect(await insightsFor(post, reader)).toBeNull();
    const reply = (await createPost(reader, { type: "DEBATE", body: "Since when?", parentId: post })).id;
    expect(await insightsFor(reply, reader)).toBeNull();
    expect((await insightsFor(post, author))?.replies).toBe(1);
    await db.post.update({ where: { id: post }, data: { removedAt: new Date(), removalReason: "SPAM" } });
    expect(await countSeen([post], reader, reader)).toBe(0);
    expect(await insightsFor(post, author)).toBeNull();
  });
});
