// Feedback to the people who run the site. What must hold: anyone can send it; it is private (only an administrator
// reads it, not a moderator, not its writer's neighbours); a flood is braked; nothing about a visitor is kept but what
// they chose to give; it goes with its writer's account; and it is not kept for ever.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { deleteAccount } = await import("@/lib/accounts/deletion");
const { FEEDBACK_KEPT_DAYS, FEEDBACK_MAX, FEEDBACK_PER_DAY, FeedbackError, HANDLED_FEEDBACK_KEPT_DAYS, VISITOR_FEEDBACK_PER_HOUR, feedbackInbox, forgetOldFeedback, handleFeedback, newFeedbackCount, pageOf, sendFeedback } = await import("@/lib/site/feedback");
const { housekeeping } = await import("@/lib/site/housekeeping");

const DAY = 86_400_000;
let reporter: { id: string; role: "USER" };
let moderator: { id: string; role: "MODERATOR" };
let owner: { id: string; role: "ADMIN" };
beforeAll(async () => {
  const make = async (username: string, role: "USER" | "MODERATOR" | "ADMIN") => (await db.user.create({ data: { email: `${username}@example.test`, username, role }, select: { id: true } })).id;
  reporter = { id: await make("field_reporter", "USER"), role: "USER" };
  moderator = { id: await make("a_moderator", "MODERATOR"), role: "MODERATOR" };
  owner = { id: await make("the_owner", "ADMIN"), role: "ADMIN" };
});

describe("sending feedback", () => {
  it("is kept with its writer when they are signed in, and with what it is about", async () => {
    expect(await sendFeedback(reporter.id, { kind: "PROBLEM", message: "  The map does not load on my phone.\r\nIt stays grey.  ", page: "/local?place=quarry#top", fromApp: true, replyTo: "ignored@example.test" })).toBe(true);
    const [kept] = await db.feedback.findMany({ where: { userId: reporter.id } });
    expect(kept).toMatchObject({ kind: "PROBLEM", message: "The map does not load on my phone.\nIt stays grey.", page: "/local", fromApp: true, status: "NEW" });
    expect(kept.replyTo).toBeNull();   // (someone signed in is answered through their account, not an address typed here)
  });

  it("can be sent by a visitor, with an address to answer only if they give one, and nothing else about them", async () => {
    await sendFeedback(null, { kind: "IDEA", message: "Let me sort the news by time.", replyTo: " Visitor@Example.Test " });
    await sendFeedback(null, { kind: "OTHER", message: "I could not sign in at all." });
    const kept = await db.feedback.findMany({ where: { userId: null }, orderBy: { createdAt: "asc" } });
    expect(kept.map((row) => row.replyTo)).toEqual(["visitor@example.test", null]);
    expect(Object.keys(kept[0]).sort()).toEqual(["createdAt", "fromApp", "handledAt", "id", "kind", "message", "page", "replyTo", "status", "userId"]);
  });

  it("is refused with a reason when it is empty, too long, of no known kind, or its address is not one", async () => {
    for (const [input, reason] of [
      [{ kind: "PROBLEM", message: "  hi " }, /a little more/],
      [{ kind: "PROBLEM", message: "x".repeat(FEEDBACK_MAX + 1) }, /too long/],
      [{ kind: "COMPLAINT", message: "Something is wrong here." }, /what kind/],
      [{ kind: "IDEA", message: "Something is wrong here.", replyTo: "not an address" }, /email address/],
    ] as const) {
      await expect(sendFeedback(null, input)).rejects.toThrow(reason);
      await expect(sendFeedback(null, input)).rejects.toBeInstanceOf(FeedbackError);
    }
  });

  it("from a program that fills the field no person sees is dropped, without saying so", async () => {
    const before = await db.feedback.count();
    expect(await sendFeedback(null, { kind: "OTHER", message: "Buy cheap watches today.", trap: "http://spam.example" })).toBe(false);
    expect(await db.feedback.count()).toBe(before);
  });

  it("is braked: so much from one person in a day, so much from visitors in an hour", async () => {
    const eager = (await db.user.create({ data: { email: "eager@example.test", username: "eager_person" }, select: { id: true } })).id;
    for (let sent = 0; sent < FEEDBACK_PER_DAY; sent += 1) await sendFeedback(eager, { kind: "IDEA", message: `Idea number ${sent + 1}.` });
    await expect(sendFeedback(eager, { kind: "IDEA", message: "One more idea." })).rejects.toThrow(/a lot of feedback today/);
    // (the next day they can again)
    expect(await sendFeedback(eager, { kind: "IDEA", message: "One more idea." }, new Date(Date.now() + DAY + 1000))).toBe(true);

    const later = new Date(Date.now() + 10 * DAY);
    for (let sent = 0; sent < VISITOR_FEEDBACK_PER_HOUR; sent += 1) await sendFeedback(null, { kind: "OTHER", message: `Visitor message ${sent + 1}.` }, later);
    await expect(sendFeedback(null, { kind: "OTHER", message: "And another one." }, later)).rejects.toThrow(/try again in an hour/);
    expect(await sendFeedback(reporter.id, { kind: "OTHER", message: "Signed in, I can still write." }, later)).toBe(true);   // (the brake on visitors is not a brake on people signed in)
    await db.feedback.deleteMany({ where: { OR: [{ userId: eager }, { message: { startsWith: "Visitor message" } }, { message: "Signed in, I can still write." }] } });
  });

  it("records the page someone came from only as a path of this site, without what was searched for", () => {
    expect(pageOf("/news?q=secret+search#x")).toBe("/news");
    expect(pageOf("http://localhost:3000/post/abc?x=1", "http://localhost:3000")).toBe("/post/abc");
    expect(pageOf("/feedback")).toBeNull();   // (coming from the feedback page itself says nothing)
    for (const elsewhere of ["https://elsewhere.example/page", "//elsewhere.example", "/\\elsewhere", "javascript:alert(1)", "", null, undefined]) expect(pageOf(elsewhere, "http://localhost:3000"), String(elsewhere)).toBeNull();
    expect(pageOf(`/${"a".repeat(500)}`)).toHaveLength(200);
  });
});

describe("reading feedback", () => {
  it("is for an administrator only: not a moderator, not the person who wrote it, not a visitor", async () => {
    for (const other of [moderator, reporter, null]) {
      expect(await feedbackInbox(other)).toBeNull();
      expect(await newFeedbackCount(other)).toBe(0);
      const [one] = await db.feedback.findMany({ take: 1 });
      await expect(handleFeedback(other, one.id, "delete")).rejects.toThrow(/Only an administrator/);
      expect(await db.feedback.count({ where: { id: one.id } })).toBe(1);
    }
    const inbox = (await feedbackInbox(owner))!;
    expect(inbox.length).toBe(await db.feedback.count({ where: { status: "NEW" } }));
    expect(inbox.length).toBeGreaterThanOrEqual(3);
    expect(await newFeedbackCount(owner)).toBe(inbox.length);
    // from whom: a username for someone signed in, an address or nothing for a visitor; never an email of an account
    const mine = inbox.find((item) => item.user?.username === "field_reporter")!;
    expect(mine.message).toContain("The map does not load");
    expect(JSON.stringify(inbox)).not.toContain("field_reporter@example.test");
  });

  it("lets the administrator mark it as dealt with, put it back, and delete it", async () => {
    const [first] = (await feedbackInbox(owner))!;
    const waiting = await newFeedbackCount(owner);
    await handleFeedback(owner, first.id, "done");
    expect(await newFeedbackCount(owner)).toBe(waiting - 1);
    expect((await feedbackInbox(owner, "done"))!.map((item) => item.id)).toEqual([first.id]);
    expect((await db.feedback.findUniqueOrThrow({ where: { id: first.id } })).handledAt).not.toBeNull();
    await handleFeedback(owner, first.id, "reopen");
    expect(await db.feedback.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ status: "NEW", handledAt: null });
    await handleFeedback(owner, first.id, "delete");
    expect(await db.feedback.count({ where: { id: first.id } })).toBe(0);
    await handleFeedback(owner, first.id, "delete");   // (deleted in another tab meanwhile: not an error)
  });
});

describe("how long feedback is kept", () => {
  it("goes with its writer's account when the account is deleted", async () => {
    const leaving = (await db.user.create({ data: { email: "leaving@example.test", username: "leaving_soon" }, select: { id: true } })).id;
    await sendFeedback(leaving, { kind: "PRAISE", message: "I liked the evidence badges." });
    expect(await db.feedback.count({ where: { userId: leaving } })).toBe(1);
    await deleteAccount(leaving);
    expect(await db.feedback.count({ where: { message: "I liked the evidence badges." } })).toBe(0);
  });

  it("is deleted a while after it was dealt with, and in any case after a year: the hourly tidy-up does it", async () => {
    const now = new Date("2031-06-01T12:00:00Z");
    const at = (days: number) => new Date(now.getTime() - days * DAY);
    await db.feedback.deleteMany({});
    await db.feedback.createMany({
      data: [
        { kind: "IDEA", message: "new, recent", createdAt: at(5) },
        { kind: "IDEA", message: "new, nearly a year old", createdAt: at(FEEDBACK_KEPT_DAYS - 1) },
        { kind: "IDEA", message: "new, over a year old", createdAt: at(FEEDBACK_KEPT_DAYS + 1) },
        { kind: "IDEA", message: "dealt with last week", createdAt: at(40), status: "DONE", handledAt: at(7) },
        { kind: "IDEA", message: "dealt with long ago", createdAt: at(200), status: "DONE", handledAt: at(HANDLED_FEEDBACK_KEPT_DAYS + 1) },
      ],
    });
    expect((await housekeeping(now)).feedback).toBe(2);
    expect((await db.feedback.findMany({ orderBy: { createdAt: "desc" } })).map((row) => row.message)).toEqual(["new, recent", "dealt with last week", "new, nearly a year old"]);
    expect(await forgetOldFeedback(now)).toBe(0);   // nothing left to do
  });
});
