// Told of reports from one's own place (the owner's list, 15 October 2026: "Real-time alerts about things happening
// near you"), against a real (temporary) database. The rules that must hold: only people who asked, in the place the
// report is from; three a day at most each; never their own, never a reply, never from someone they muted or blocked,
// never from an account made in the last day. The people and places are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { NEARBY_JOB, NEARBY_PER_DAY, setNearbyAlerts, tellNearby } = await import("@/lib/notifications/nearby");
const { notificationsFor } = await import("@/lib/notifications");

let made = 0;
const lastWeek = new Date(Date.now() - 7 * 86_400_000);
const person = async (name: string, extra: Record<string, unknown> = {}) =>
  (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: `${name[0].toUpperCase()}${name.slice(1)}`, createdAt: lastWeek, ...extra }, select: { id: true } })).id;
const report = (author: string, place: string, words = "Water over the road.") => createPost(author, { type: "LOCAL_ISSUE", headline: words.slice(0, 40), body: words, place });

let harbour: string;
let reporter: string, near: string, notAsked: string, elsewhere: string;
beforeAll(async () => {
  harbour = (await db.location.upsert({ where: { slug: "harbour-row" }, update: {}, create: { slug: "harbour-row", name: "Harbour Row" }, select: { id: true } })).id;
  const other = (await db.location.upsert({ where: { slug: "mill-road" }, update: {}, create: { slug: "mill-road", name: "Mill Road" }, select: { id: true } })).id;
  [reporter, near, notAsked, elsewhere] = await Promise.all([person("reporter"), person("near", { homeLocationId: harbour }), person("unasked", { homeLocationId: harbour }), person("elsewhere", { homeLocationId: other })]);
  await setNearbyAlerts(near, true);
  await setNearbyAlerts(elsewhere, true);
});

describe("a report from a place", () => {
  it("is told to the people there who asked, in the background, with what it is about", async () => {
    const made = await report(reporter, "Harbour Row", "The harbour wall has a crack in it.");
    expect(await db.job.count({ where: { type: NEARBY_JOB, dedupeKey: made.id } })).toBe(1);
    expect(await tellNearby(made.id)).toBe(1);
    const told = (await notificationsFor(near)).filter((note) => note.kind === "NEARBY");
    expect(told[0]).toMatchObject({ text: "Reporter reported from your place", detail: "The harbour wall has a crack in it.", href: `/post/${made.id}` });
    expect((await notificationsFor(notAsked)).filter((note) => note.kind === "NEARBY")).toHaveLength(0);
    expect((await notificationsFor(elsewhere)).filter((note) => note.kind === "NEARBY")).toHaveLength(0);
  });

  it("is told three times a day at most, never to its author, never from a muted or blocked person or a new account", async () => {
    const reader = await person("reader", { homeLocationId: harbour, nearbyAlerts: true });
    // their own report: not told
    const own = await report(reader, "Harbour Row", "My own report.");
    await tellNearby(own.id);
    expect((await notificationsFor(reader)).filter((note) => note.kind === "NEARBY")).toHaveLength(0);
    // a muted reporter, a blocked one, an account made today
    const [muted, blocked] = await Promise.all([person("muted"), person("blocked")]);
    const fresh = await person("fresh", { createdAt: new Date() });
    await db.mute.create({ data: { muterId: reader, mutedId: muted } });
    await db.block.create({ data: { blockerId: reader, blockedId: blocked } });
    for (const who of [muted, blocked, fresh]) await tellNearby((await report(who, "Harbour Row", `A report by ${who}.`)).id);
    expect((await notificationsFor(reader)).filter((note) => note.kind === "NEARBY")).toHaveLength(0);
    // three a day
    for (let at = 0; at < NEARBY_PER_DAY + 2; at += 1) await tellNearby((await report(reporter, "Harbour Row", `Report number ${at}.`)).id);
    expect((await notificationsFor(reader)).filter((note) => note.kind === "NEARBY")).toHaveLength(NEARBY_PER_DAY);
    // a reply is never told
    const reply = await createPost(reporter, { type: "DEBATE", body: "More on this.", parentId: own.id });
    expect(await tellNearby(reply.id)).toBe(0);
  });
});
