// Polls and quote posts (the owner's list, 15 October 2026), against a real (temporary) database. The rules that must
// hold: a poll is two to four different answers, asked in a post of one's own, open for 1, 3 or 7 days; each person
// answers once, never their own poll, never across a block, never once it has closed; the counts are shown and who
// chose what never is. A quote is of a post of its own that is still there, across no block; its author is told once;
// the quoted post deleted, the quote says so. The people are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { deletePost } = await import("@/lib/posts/manage");
const { PollError, answerPoll, pollFor } = await import("@/lib/posts/polls");
const { timeLeft } = await import("@/lib/posts/poll-rules");
const { notificationsFor } = await import("@/lib/notifications");
const { exportData } = await import("@/lib/accounts/export");

let made = 0;
const person = async (name: string) =>
  (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: `${name[0].toUpperCase()}${name.slice(1)}` }, select: { id: true } })).id;
const ask = (author: string, options: string[], days = 1) =>
  createPost(author, { type: "LOCAL_ISSUE", headline: "The new crossing", body: "Should the crossing by the school have lights?", place: "Kelso Street", poll: { options, days } });
const pollOf = async (postId: string) => (await db.poll.findUniqueOrThrow({ where: { postId }, select: { id: true, options: { orderBy: { position: "asc" }, select: { id: true } } } }));

let asker: string, ana: string, ben: string;
beforeAll(async () => {
  [asker, ana, ben] = await Promise.all([person("asker"), person("ana"), person("ben")]);
});

describe("a poll", () => {
  it("is two to four different answers, in a post of one's own, open for a day, three days or a week", async () => {
    const made = await ask(asker, ["Yes", "No", "Not sure"], 3);
    const poll = await db.poll.findUniqueOrThrow({ where: { postId: made.id }, include: { options: { orderBy: { position: "asc" } } } });
    expect(poll.options.map((option) => option.text)).toEqual(["Yes", "No", "Not sure"]);
    expect(Math.round((poll.closesAt!.getTime() - Date.now()) / 86_400_000)).toBe(3);
    for (const options of [["Only one"], ["A", "B", "C", "D", "E"], ["Same", "same"], ["Fine", ""]]) {
      await expect(ask(asker, options), JSON.stringify(options)).rejects.toBeInstanceOf(PostError);
    }
    await expect(ask(asker, ["Yes", "No"], 2)).rejects.toBeInstanceOf(PostError);
    // not in a reply
    await expect(createPost(ana, { type: "DEBATE", body: "Lights, please.", parentId: made.id, poll: { options: ["A", "B"], days: 1 } })).rejects.toBeInstanceOf(PostError);
  });

  it("is answered once by each person, never by its author, never across a block, never once closed; counts shown, choices never", async () => {
    const made = await ask(asker, ["Yes", "No"]);
    const { id, options } = await pollOf(made.id);
    const after = await answerPoll(ana, id, options[0].id);
    expect(after).toMatchObject({ total: 1, mine: options[0].id, open: true });
    expect(after.options.map((option) => option.votes)).toEqual([1, 0]);
    // a second answer, even a different one, leaves the first
    expect((await answerPoll(ana, id, options[1].id)).options.map((option) => option.votes)).toEqual([1, 0]);
    await expect(answerPoll(asker, id, options[0].id)).rejects.toBeInstanceOf(PollError);
    await expect(answerPoll(ben, id, "not-an-answer")).rejects.toBeInstanceOf(PollError);
    await db.block.create({ data: { blockerId: asker, blockedId: ben } });
    await expect(answerPoll(ben, id, options[1].id)).rejects.toBeInstanceOf(PollError);
    await db.block.deleteMany({ where: { blockerId: asker, blockedId: ben } });
    // someone else looking sees the counts and no one's choice
    const seen = await pollFor(id, ben);
    expect(seen).toMatchObject({ total: 1, mine: null });
    expect(JSON.stringify(seen)).not.toContain(ana);
    // closed
    await db.poll.update({ where: { id }, data: { closesAt: new Date(Date.now() - 1000) } });
    await expect(answerPoll(ben, id, options[1].id)).rejects.toThrow("This poll has closed.");
    expect((await pollFor(id, null))?.open).toBe(false);
  });

  it("says how long it has left, and is in the answerer's own data", async () => {
    const now = new Date("2026-10-16T12:00:00Z");
    expect(timeLeft(new Date("2026-10-18T13:00:00Z"), now)).toBe("2 days left");
    expect(timeLeft(new Date("2026-10-19T11:55:00Z"), now)).toBe("3 days left");   // (a three-day poll, a moment after it opened)
    expect(timeLeft(new Date("2026-10-16T17:30:00Z"), now)).toBe("5 hours left");
    expect(timeLeft(new Date("2026-10-16T12:20:00Z"), now)).toBe("20 minutes left");
    expect(timeLeft(new Date("2026-10-16T11:00:00Z"), now)).toBe("Final results");
    const data = await exportData(ana, "https://prosophic.example");
    expect(data?.pollAnswers.map((answer) => answer.answer)).toContain("Yes");
  });
});

describe("a quote", () => {
  it("is of a post of its own that is still there, across no block, and tells its author once", async () => {
    const original = await createPost(ana, { type: "LOCAL_ISSUE", headline: "Bins not collected", body: "The bins on Mill Road were not collected this week.", place: "Mill Road" });
    const quote = await createPost(ben, { type: "LOCAL_ISSUE", headline: "Same here", body: "Ours were missed too.", place: "Mill Road", quoteOfId: original.id });
    expect(await db.post.findUniqueOrThrow({ where: { id: quote.id }, select: { quoteOfId: true, quoted: true } })).toEqual({ quoteOfId: original.id, quoted: true });
    const told = (await notificationsFor(ana)).filter((note) => note.kind === "QUOTE");
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ text: "Ben quoted your post", href: `/post/${quote.id}`, detail: "Ours were missed too." });

    // not a reply, not a removed post, not across a block
    const reply = await createPost(ben, { type: "DEBATE", body: "Missed again.", parentId: original.id });
    await expect(createPost(asker, { type: "LOCAL_ISSUE", headline: "Q", body: "Quoting a reply.", place: "Mill Road", quoteOfId: reply.id })).rejects.toBeInstanceOf(PostError);
    await db.block.create({ data: { blockerId: ana, blockedId: asker } });
    await expect(createPost(asker, { type: "LOCAL_ISSUE", headline: "Q", body: "Quoting across a block.", place: "Mill Road", quoteOfId: original.id })).rejects.toBeInstanceOf(PostError);
    await db.block.deleteMany({ where: { blockerId: ana, blockedId: asker } });
    await db.post.update({ where: { id: original.id }, data: { removedAt: new Date() } });
    await expect(createPost(asker, { type: "LOCAL_ISSUE", headline: "Q", body: "Quoting a removed post.", place: "Mill Road", quoteOfId: original.id })).rejects.toBeInstanceOf(PostError);
  });

  it("says so when the post it quoted is deleted", async () => {
    const original = await createPost(ana, { type: "LOCAL_ISSUE", headline: "Streetlight out", body: "The streetlight on Quarry Lane is out.", place: "Quarry Lane" });
    const quote = await createPost(ben, { type: "LOCAL_ISSUE", headline: "Still out", body: "Still out tonight.", place: "Quarry Lane", quoteOfId: original.id });
    await deletePost(ana, original.id);
    expect(await db.post.findUnique({ where: { id: original.id } })).toBeNull();
    expect(await db.post.findUniqueOrThrow({ where: { id: quote.id }, select: { quoteOfId: true, quoted: true } })).toEqual({ quoteOfId: null, quoted: true });
  });
});
