// Accounts for people under 17 (lib/accounts/teens.ts, docs/features/teens.md). Against a real (temporary) database.
// People and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { setPrivacy } = await import("@/lib/accounts/profile");
const { setMessagesFrom } = await import("@/lib/messages");
const { deleteAccount } = await import("@/lib/accounts/deletion");
const { resetLimits } = await import("@/lib/moderation/limits");
const { SupervisionError, TEEN_PINNED, agreeAsParent, ageOn, bornFrom, countMinute, endSupervision, joiningAs, joiningData, keptOn, parentCodeFor, setTeenLimits, standingOf, stopFor, teenFor, teensOf, tidyTeens, timeSpent } = await import("@/lib/accounts/teens");

const NOW = new Date("2026-11-15T18:00:00Z");
const DAY = 86_400_000;

let made = 0;
async function person(name: string, data: Record<string, unknown> = {}): Promise<{ id: string; username: string }> {
  made += 1;
  const username = `${name}_${made}`;
  const { id } = await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 7 * DAY), ...data } as never, select: { id: true } });
  return { id, username };
}
const adult = (name = "parent") => person(name, { birthYear: 1985, birthMonth: 3 });
/** Someone 15 on NOW, who has joined and is waiting for a parent. */
const teen = (name = "teen", now = NOW) => person(name, joiningData({ year: 2011, month: 6 }, now));

async function codeOf(teenId: string, now = NOW) {
  return (await parentCodeFor(teenId, now))!;
}
async function supervised() {
  resetLimits();
  const parent = await adult();
  const child = await teen();
  await agreeAsParent(parent.id, await codeOf(child.id), NOW);
  return { parent, child };
}
const refused = (work: Promise<unknown>) => expect(work).rejects.toBeInstanceOf(SupervisionError);

describe("an age", () => {
  it("is the age certainly reached: in their birth month, the younger", () => {
    const born = { year: 2010, month: 11 };
    expect(ageOn(born, new Date("2026-10-15T00:00:00Z"))).toBe(15);
    expect(ageOn(born, new Date("2026-11-30T00:00:00Z"))).toBe(15);
    expect(ageOn(born, new Date("2026-12-01T00:00:00Z"))).toBe(16);
  });

  it("decides how someone joins", () => {
    expect(joiningAs({ year: 2014, month: 1 }, NOW)).toBe("too-young");   // 12
    expect(joiningAs({ year: 2013, month: 10 }, NOW)).toBe("teen");       // 13
    expect(joiningAs({ year: 2010, month: 1 }, NOW)).toBe("teen");        // 16
    expect(joiningAs({ year: 2009, month: 10 }, NOW)).toBe("adult");      // 17
    expect(joiningAs({ year: 2009, month: 11 }, NOW)).toBe("teen");       // (17 this month, perhaps: not certainly)
  });

  it("must be a month and year someone could have", () => {
    expect(bornFrom("6", "2000", NOW)).toEqual({ year: 2000, month: 6 });
    for (const [month, year] of [["0", "2000"], ["13", "2000"], ["x", "2000"], ["6", "2027"], ["6", "1800"], ["6", ""], [null, null]]) {
      expect(bornFrom(month, year, NOW), `${month}/${year}`).toBeNull();
    }
  });
});

describe("a teen's account", () => {
  it("starts closed, with the strongest settings and a code for a parent", async () => {
    const child = await teen();
    const row = await db.user.findUniqueOrThrow({ where: { id: child.id }, select: { teen: true, awaitingParent: true, searchable: true, messagesFrom: true, placeDelayMinutes: true, coverSensitive: true } });
    expect(row).toMatchObject({ teen: true, awaitingParent: true, searchable: false, messagesFrom: "FOLLOWING", placeDelayMinutes: 180, coverSensitive: true });
    expect(await codeOf(child.id)).toMatch(/^[A-Z2-9]{8}$/);
  });

  it("keeps its settings, whatever is sent", async () => {
    const child = await teen();
    await setPrivacy(child.id, { showPlace: true, searchable: true, repliesFrom: "EVERYONE", mentionsFrom: "EVERYONE", readReceipts: true, showActive: true, showFollows: true, coverSensitive: false, allowCopies: true, footageFrom: "EVERYONE" });
    await setMessagesFrom(child.id, "EVERYONE");
    const row = await db.user.findUniqueOrThrow({ where: { id: child.id }, select: { showPlace: true, searchable: true, repliesFrom: true, mentionsFrom: true, showFollows: true, coverSensitive: true, allowCopies: true, footageFrom: true, messagesFrom: true, placeDelayMinutes: true } });
    expect(row).toMatchObject({ showPlace: false, searchable: false, repliesFrom: "FOLLOWING", mentionsFrom: "FOLLOWING", showFollows: false, coverSensitive: true, allowCopies: false, footageFrom: "NOBODY", messagesFrom: "FOLLOWING", placeDelayMinutes: 180 });
    expect(await keptOn(child.id, { placeDelayMinutes: 0 })).toMatchObject({ placeDelayMinutes: TEEN_PINNED.placeDelayMinutes });
  });

  it("leaves anyone else's choices alone", async () => {
    const grown = await adult("grown");
    await setMessagesFrom(grown.id, "NOBODY");
    expect((await db.user.findUniqueOrThrow({ where: { id: grown.id }, select: { messagesFrom: true } })).messagesFrom).toBe("NOBODY");
    expect(await keptOn(grown.id, { placeDelayMinutes: 0 })).toEqual({ placeDelayMinutes: 0 });
  });

  it("never keeps an exact position on a post, and holds its place back", async () => {
    resetLimits();
    const { child } = await supervised();
    const before = Date.now();
    const { id } = await createPost(child.id, { type: "REPORT", headline: "The bridge is closed", body: "The bridge on Mill Road is closed this morning.", place: "Lindale", precise: { latitude: 44.9, longitude: -93.2 } } as never);
    const post = await db.post.findUniqueOrThrow({ where: { id }, select: { preciseLocationOptIn: true, preciseLatitude: true, preciseLongitude: true, placeShownAt: true } });
    expect(post).toMatchObject({ preciseLocationOptIn: false, preciseLatitude: null, preciseLongitude: null });
    expect(post.placeShownAt!.getTime()).toBeGreaterThan(before + 170 * 60_000);
  });
});

describe("a parent agreeing", () => {
  it("opens the account, and the code is gone", async () => {
    const { child } = await supervised();
    expect((await db.user.findUniqueOrThrow({ where: { id: child.id }, select: { awaitingParent: true } })).awaitingParent).toBe(false);
    expect((await db.supervision.findUniqueOrThrow({ where: { teenId: child.id }, select: { code: true } })).code).toBeNull();
    expect(await parentCodeFor(child.id, NOW)).toBeNull();
  });

  it("takes the code however it is typed", async () => {
    resetLimits();
    const parent = await adult();
    const child = await teen();
    const code = await codeOf(child.id);
    expect(await agreeAsParent(parent.id, ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `, NOW)).toBe(child.username);
  });

  it("must be an adult who has said so", async () => {
    resetLimits();
    const child = await teen();
    const code = await codeOf(child.id);
    await refused(agreeAsParent((await teen("other")).id, code, NOW));
    await refused(agreeAsParent((await person("unknown")).id, code, NOW));                                     // (no age given)
    await refused(agreeAsParent((await person("young", { birthYear: 2009, birthMonth: 1 })).id, code, NOW));   // 17
    expect((await db.user.findUniqueOrThrow({ where: { id: child.id }, select: { awaitingParent: true } })).awaitingParent).toBe(true);
  });

  it("needs the right code, from the last seven days", async () => {
    resetLimits();
    const parent = await adult();
    const child = await teen();
    const code = await codeOf(child.id);
    await refused(agreeAsParent(parent.id, "NOTACODE", NOW));
    await refused(agreeAsParent(parent.id, code, new Date(NOW.getTime() + 8 * DAY)));
    const again = await parentCodeFor(child.id, new Date(NOW.getTime() + 8 * DAY));
    expect(again).not.toBe(code);
  });
});

describe("the limits", () => {
  const none = { dailyMinutes: null, weeklyMinutes: null, allowedFrom: null, allowedTo: null, zone: "UTC" };

  it("stop them by the day, the week and the hour", () => {
    expect(stopFor(none, { today: 900, week: 9000 }, NOW)).toBeNull();
    expect(stopFor({ ...none, dailyMinutes: 60 }, { today: 59, week: 59 }, NOW)).toBeNull();
    expect(stopFor({ ...none, dailyMinutes: 60 }, { today: 60, week: 60 }, NOW)).toBe("day");
    expect(stopFor({ ...none, weeklyMinutes: 120 }, { today: 10, week: 120 }, NOW)).toBe("week");
    expect(stopFor({ ...none, allowedFrom: 7, allowedTo: 21 }, { today: 0, week: 0 }, new Date("2026-11-15T12:00:00Z"))).toBeNull();
    expect(stopFor({ ...none, allowedFrom: 7, allowedTo: 21 }, { today: 0, week: 0 }, new Date("2026-11-15T22:00:00Z"))).toBe("hours");
    expect(stopFor({ ...none, allowedFrom: 7, allowedTo: 21 }, { today: 0, week: 0 }, new Date("2026-11-15T03:00:00Z"))).toBe("hours");
  });

  it("count a minute once, however many windows are open", async () => {
    const { child } = await supervised();
    await countMinute(child.id, NOW);
    await countMinute(child.id, new Date(NOW.getTime() + 10_000));
    await countMinute(child.id, new Date(NOW.getTime() + 60_000));
    expect((await timeSpent(child.id, null, new Date(NOW.getTime() + 60_000))).today).toBe(2);
  });

  it("are reached, and say so", async () => {
    const { parent, child } = await supervised();
    await setTeenLimits(parent.id, child.id, { daily: 30, weekly: null, from: null, to: null, zone: "UTC" });
    await db.teenTime.create({ data: { userId: child.id, day: "2026-11-15", minutes: 29, updatedAt: NOW } });
    expect(await standingOf(child.id, NOW)).toBeNull();
    expect(await countMinute(child.id, new Date(NOW.getTime() + 60_000))).toBe("day");
  });

  it("are set only by the parent who supervises them, and only to what is offered", async () => {
    const { parent, child } = await supervised();
    const stranger = await adult("stranger");
    await refused(setTeenLimits(stranger.id, child.id, { daily: 30, weekly: null, from: null, to: null, zone: null }));
    await setTeenLimits(parent.id, child.id, { daily: 7, weekly: 120, from: 7, to: null, zone: null });
    expect(await db.supervision.findUniqueOrThrow({ where: { teenId: child.id }, select: { dailyMinutes: true, weeklyMinutes: true, allowedFrom: true, allowedTo: true } })).toEqual({ dailyMinutes: null, weeklyMinutes: 120, allowedFrom: null, allowedTo: null });
  });
});

describe("what a parent can reach", () => {
  it("is their own teens and nobody else's", async () => {
    const { parent, child } = await supervised();
    const stranger = await adult("stranger");
    expect((await teensOf(parent.id, NOW)).map((one) => one.teenId)).toEqual([child.id]);
    expect(await teensOf(stranger.id, NOW)).toEqual([]);
    expect(await teenFor(stranger.id, child.username, NOW)).toBeNull();
    expect((await teenFor(parent.id, child.username, NOW))?.teenId).toBe(child.id);
  });

  it("holds the time, the limits and who they are, and nothing they said", async () => {
    const { parent, child } = await supervised();
    const seen = JSON.stringify(await teenFor(parent.id, child.username, NOW));
    for (const word of ["message", "email", "body", "birth"]) expect(seen.toLowerCase()).not.toContain(word);
  });
});

describe("ending", () => {
  it("a parent stopping closes the account until an adult agrees again", async () => {
    const { parent, child } = await supervised();
    await refused(endSupervision((await adult("stranger")).id, child.id, NOW));
    await endSupervision(parent.id, child.id, NOW);
    expect((await db.user.findUniqueOrThrow({ where: { id: child.id }, select: { awaitingParent: true } })).awaitingParent).toBe(true);
    expect(await codeOf(child.id)).toBeTruthy();
  });

  it("a parent's account going does the same", async () => {
    const { parent, child } = await supervised();
    await deleteAccount(parent.id);
    expect((await db.user.findUniqueOrThrow({ where: { id: child.id }, select: { awaitingParent: true } })).awaitingParent).toBe(true);
    expect((await db.supervision.findUniqueOrThrow({ where: { teenId: child.id }, select: { parentId: true } })).parentId).toBeNull();
  });

  it("at 17 the account is theirs, and what was counted goes", async () => {
    const { child } = await supervised();
    await db.teenTime.create({ data: { userId: child.id, day: "2026-11-15", minutes: 20, updatedAt: NOW } });
    await tidyTeens(new Date("2028-07-01T00:00:00Z"));
    expect(await db.user.findUniqueOrThrow({ where: { id: child.id }, select: { teen: true, awaitingParent: true } })).toEqual({ teen: false, awaitingParent: false });
    expect(await db.supervision.count({ where: { teenId: child.id } })).toBe(0);
    expect(await db.teenTime.count({ where: { userId: child.id } })).toBe(0);
    expect(await db.notification.count({ where: { userId: child.id, detail: { contains: "your account is your own" } } })).toBe(1);
  });

  it("an account no parent ever agreed for goes after 30 days; one a parent agreed for stays, closed", async () => {
    const waiting = await teen("waiting");
    const { parent, child } = await supervised();
    await endSupervision(parent.id, child.id, NOW);
    await db.supervision.updateMany({ where: { teenId: { in: [waiting.id, child.id] } }, data: { createdAt: new Date(Date.now() - 31 * DAY) } });
    await tidyTeens(new Date());
    expect(await db.user.count({ where: { id: waiting.id } })).toBe(0);
    expect(await db.user.count({ where: { id: child.id } })).toBe(1);
  });

  it("minutes older than eight days go", async () => {
    const { child } = await supervised();
    await db.teenTime.createMany({ data: [{ userId: child.id, day: "2026-11-01", minutes: 5, updatedAt: NOW }, { userId: child.id, day: "2026-11-14", minutes: 5, updatedAt: NOW }] });
    await tidyTeens(NOW);
    expect((await db.teenTime.findMany({ where: { userId: child.id }, select: { day: true } })).map((one) => one.day)).toEqual(["2026-11-14"]);
  });
});
