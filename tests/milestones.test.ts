// Celebrations with Peeper (lib/posts/milestones.ts; the owner, 12 November 2026): the first time someone confirms what a
// reporter saw, a number of confirmed reports, each year of reporting; each said once. Against a real (temporary)
// database. People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { toggleCorroborate } = await import("@/lib/posts/corroboration");
const { afterVerified, reportingAnniversaries, CONFIRMED_COUNTS } = await import("@/lib/posts/milestones");
const { resetLimits } = await import("@/lib/moderation/limits");

const DAY = 86_400_000;
let made = 0;
async function person(name: string): Promise<string> {
  made += 1;
  return (await db.user.create({ data: { email: `${name}_${made}@example.test`, username: `${name}_${made}`, createdAt: new Date(Date.now() - 400 * DAY) }, select: { id: true } })).id;
}
const report = async (authorId: string) => {
  made += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `Wexmoor market, report ${made}`, body: `The market at Wexmoor opened late today, ${made}.`, place: "Wexmoor" } as never)).id;
};
const milestones = (userId: string) => db.notification.findMany({ where: { userId, kind: "MILESTONE" }, select: { detail: true } }).then((rows) => rows.map((row) => row.detail));

describe("celebrations", () => {
  it("say the first time anyone confirmed what a reporter saw, once", async () => {
    resetLimits();
    const [reporter, first, second] = [await person("reporter"), await person("witness"), await person("witness")];
    const one = await report(reporter);
    const two = await report(reporter);
    await toggleCorroborate(first, one);
    await toggleCorroborate(second, two);
    expect(await milestones(reporter)).toEqual(["first-confirmation"]);
    // (and the first report has its own welcome)
    expect(await db.notification.count({ where: { userId: reporter, kind: "FIRST_REPORT" } })).toBe(1);
  });
  it("say a number of confirmed reports, once each", async () => {
    const reporter = await person("reporter");
    const ids: string[] = [];
    for (let at = 0; at < CONFIRMED_COUNTS[0]; at += 1) ids.push(await report(reporter));
    await db.post.updateMany({ where: { id: { in: ids.slice(0, -1) } }, data: { status: "VERIFIED" } });
    expect(await afterVerified(reporter)).toBe(false);
    await db.post.update({ where: { id: ids.at(-1)! }, data: { status: "VERIFIED" } });
    expect(await afterVerified(reporter)).toBe(true);
    expect(await afterVerified(reporter)).toBe(false);
    expect(await milestones(reporter)).toEqual([`confirmed-${CONFIRMED_COUNTS[0]}`]);
  });
  it("say a year of reporting, from the first report, once", async () => {
    const reporter = await person("reporter");
    const id = await report(reporter);
    await db.post.update({ where: { id }, data: { createdAt: new Date(Date.now() - 366 * DAY) } });
    expect(await reportingAnniversaries(new Date())).toBeGreaterThanOrEqual(1);
    expect(await milestones(reporter)).toEqual(["year-1"]);
    await reportingAnniversaries(new Date());
    expect(await milestones(reporter)).toEqual(["year-1"]);
  });
});
