// A local issue marked fixed (lib/posts/fixed.ts; the owner, 7 November 2026): by its reporter alone, only a local issue
// that is not an appeal; the people who saw it too or saved it are told, not who reported it when it was anonymous.
// Against a real (temporary) database. The people and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { FixError, markFixed } = await import("@/lib/posts/fixed");

let made = 0;
const person = async (name: string) =>
  (await db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;

describe("a local issue marked fixed", () => {
  it("is marked by its reporter alone, tells who saw it too or saved it, and can be taken back", async () => {
    const [reporter, witness, keeper, stranger] = await Promise.all([person("reporter"), person("witness"), person("keeper"), person("stranger")]);
    const issue = (await createPost(reporter, { type: "LOCAL_ISSUE", headline: "Pothole on Mill Road", body: "A deep pothole by the bus stop on Mill Road.", place: "Ashby Vale" })).id;
    const report = (await createPost(reporter, { type: "REPORT", headline: "Market reopened", body: "The market reopened this morning." })).id;
    await db.vote.create({ data: { kind: "CORROBORATE", userId: witness, postId: issue } });
    await db.save.create({ data: { userId: keeper, postId: issue } });
    await expect(markFixed(stranger, issue, true)).rejects.toBeInstanceOf(FixError);
    await expect(markFixed(reporter, report, true)).rejects.toBeInstanceOf(FixError);
    await markFixed(reporter, issue, true);
    expect((await db.post.findUniqueOrThrow({ where: { id: issue }, select: { fixedAt: true } })).fixedAt).not.toBeNull();
    const told = await db.notification.findMany({ where: { kind: "ISSUE_FIXED", postId: issue }, select: { userId: true, actorId: true } });
    expect(told.map((one) => one.userId).sort()).toEqual([witness, keeper].sort());
    expect(told.every((one) => one.actorId === reporter)).toBe(true);
    await markFixed(reporter, issue, true);   // (said again: nobody is told twice)
    expect(await db.notification.count({ where: { kind: "ISSUE_FIXED", postId: issue } })).toBe(2);
    await markFixed(reporter, issue, false);
    expect((await db.post.findUniqueOrThrow({ where: { id: issue }, select: { fixedAt: true } })).fixedAt).toBeNull();
  });
});
