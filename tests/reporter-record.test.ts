// A reporter's record on their profile and dashboard (lib/accounts/record.ts): the accuracy rate of their checked
// reports, corroborations, corrections, posts a moderator took down, badges for what was done well, their longer
// written reports, and the events they reported on. Against a real (temporary) database. People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { editPost } = await import("@/lib/posts/manage");
const { decide } = await import("@/lib/posts/verification");
const { toggleCorroborate } = await import("@/lib/posts/corroboration");
const { startEvent } = await import("@/lib/events");
const { accuracyOf, articleIds, badgesFor, eventsReportedOn, reporterRecord } = await import("@/lib/accounts/record");
const { resetLimits } = await import("@/lib/moderation/limits");

let made = 0;
async function person(name: string, data: Record<string, unknown> = {}): Promise<string> {
  made += 1;
  const username = `${name}_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 7 * 86_400_000), ...data } as never, select: { id: true } })).id;
}
let words = 0;
async function report(authorId: string, body?: string): Promise<string> {
  words += 1;
  return (await createPost(authorId, { type: "REPORT", headline: `Ferry delayed at Tolbridge, report ${words}`, body: body ?? `The morning ferry left forty minutes late, at ${words} past eight.`, place: "Tolbridge" })).id;
}

describe("the accuracy rate", () => {
  it("is of the checked reports only, and none when nothing was checked", () => {
    expect(accuracyOf(0, 0)).toBeNull();
    expect(accuracyOf(3, 4)).toBe(75);
    expect(accuracyOf(2, 3)).toBe(67);
  });
});

describe("badges", () => {
  it("are for verified reports, witnesses and corrections, never for how often someone posts", () => {
    expect(badgesFor({ verified: 0, corroborations: 0, corrections: 0 })).toEqual([]);
    expect(badgesFor({ verified: 1, corroborations: 0, corrections: 0 }).map((badge) => badge.words)).toEqual(["First verified report"]);
    expect(badgesFor({ verified: 57, corroborations: 30, corrections: 2 }).map((badge) => badge.words)).toEqual(["50 verified reports", "Confirmed by 25 witnesses", "Corrects their reports"]);
  });
});

describe("a reporter's record", () => {
  it("counts reports, checked ones, witnesses, corrections and what a moderator took down", async () => {
    resetLimits();
    const ana = await person("ana");
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const moderator = await person("moderator", { role: "MODERATOR" });
    const witness = await person("witness");
    const good = await report(ana);
    const wrong = await report(ana);
    const unchecked = await report(ana);
    const removed = await report(ana);
    await decide(checker, good, "VERIFIED", "The ferry company's notice says the same.");
    await decide(checker, wrong, "FALSE", "The ferry left on time, the timetable shows it.");
    await toggleCorroborate(witness, good);
    await editPost(ana, unchecked, { headline: "Ferry delayed at Tolbridge", body: "The morning ferry left forty-five minutes late.", correction: true, note: "It was forty-five minutes, not forty." });
    await db.post.update({ where: { id: removed }, data: { removedAt: new Date(), removedById: moderator } });
    const record = await reporterRecord(ana);
    expect(record).toMatchObject({ reports: 3, checked: 2, verified: 1, falseReports: 1, accuracy: 50, corroborations: 1, corrections: 1, removed: 1 });
    expect(record.badges.map((badge) => badge.key)).toEqual(["verified-1", "corrects"]);
  });

  it("lists their longer written reports as articles, and the events they reported on", async () => {
    resetLimits();
    const ben = await person("ben");
    const short = await report(ben);
    const long = await report(ben, "A long account of the ferry delay. ".repeat(30));
    expect(await articleIds(ben, 600, 10)).toEqual([long]);
    const event = await startEvent(ben, short);
    expect((await eventsReportedOn(ben)).map((one) => one.id)).toEqual([event]);
  });
});
