// The outbox: reports written with no connection. The rules that must hold whatever the browser does: a post sent
// twice is published once; only the person who wrote a report sends it; a draft written on the offline page is never
// sent by itself (it has not been offered the face-blur step); and the offline page writes into the same store the
// site reads. (The storage and the sending themselves run in a real browser: e2e/outbox.spec.ts.)
import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { clientIdOk, countsFor, dueNow, editHref, forgettable, mine, newClientId, noticeFor, retryDelay, titleOf, OUTBOX_DB, OUTBOX_OWNER_KEY, OUTBOX_STORE, OUTBOX_VERSION, SENT_KEPT_MS } = await import("@/lib/outbox/logic");
const { createPost, PostError } = await import("@/lib/posts/create");
type OutboxItem = import("@/lib/outbox/logic").OutboxItem;

let reporter: string;
let other: string;
beforeAll(async () => {
  reporter = (await db.user.create({ data: { email: "reporter@example.test", username: "field_reporter" }, select: { id: true } })).id;
  other = (await db.user.create({ data: { email: "other@example.test", username: "someone_else" }, select: { id: true } })).id;
});

const report = (changes: Record<string, unknown> = {}) => ({ type: "REPORT", headline: "Bridge closed", body: "The bridge was closed on Monday.", place: "Quarry Lane", ...changes });

const item = (changes: Partial<OutboxItem> = {}): OutboxItem => ({
  id: newClientId(),
  owner: "me",
  kind: "post",
  createdAt: 1000,
  post: { headline: "Bridge closed", body: "The bridge was closed on Monday.", mediaIds: [] },
  draft: null,
  files: [],
  state: "waiting",
  problem: null,
  attempts: 0,
  nextTryAt: 0,
  postUrl: null,
  title: null,
  sentAt: null,
  ...changes,
});

describe("a post sent twice", () => {
  it("is published once: the second sending gives back the first post", async () => {
    const clientId = newClientId();
    const first = await createPost(reporter, report(), { clientId });
    const second = await createPost(reporter, report(), { clientId });
    expect(second).toEqual(first);
    expect(await db.post.count({ where: { authorId: reporter } })).toBe(1);
    expect((await db.post.findUniqueOrThrow({ where: { id: first.id } })).clientId).toBe(clientId);
  });

  it("is given back even when what is sent the second time could no longer be published", async () => {
    // (its files belong to the post by then, so checking them again would refuse it; and the answer must not depend
    // on what the device sends the second time)
    const clientId = newClientId();
    const first = await createPost(reporter, report({ headline: "Road flooded" }), { clientId });
    expect(await createPost(reporter, { nonsense: true }, { clientId })).toEqual(first);
  });

  it("at the same moment is still published once", async () => {
    const clientId = newClientId();
    const before = await db.post.count({ where: { authorId: reporter } });
    const both = await Promise.all([createPost(reporter, report({ headline: "Twice at once" }), { clientId }), createPost(reporter, report({ headline: "Twice at once" }), { clientId })]);
    expect(both[0]).toEqual(both[1]);
    expect(await db.post.count({ where: { authorId: reporter } })).toBe(before + 1);
  });

  it("belongs to its author: someone else's post with the same identifier is their own", async () => {
    const clientId = newClientId();
    const mineFirst = await createPost(reporter, report({ headline: "Mine" }), { clientId });
    const theirs = await createPost(other, report({ headline: "Theirs" }), { clientId });
    expect(theirs.id).not.toBe(mineFirst.id);
    expect((await db.post.findUniqueOrThrow({ where: { id: theirs.id } })).authorId).toBe(other);
  });

  it("without an identifier is published each time, as before, and a refused post is still refused", async () => {
    const before = await db.post.count({ where: { authorId: reporter } });
    await createPost(reporter, report({ headline: "No identifier" }));
    await createPost(reporter, report({ headline: "No identifier" }));
    expect(await db.post.count({ where: { authorId: reporter } })).toBe(before + 2);
    await expect(createPost(reporter, report({ body: "" }), { clientId: newClientId() })).rejects.toBeInstanceOf(PostError);
  });
});

describe("a post's identifier", () => {
  it("is long and plain, and anything else is refused", () => {
    expect(clientIdOk(newClientId())).toBe(true);
    expect(new Set(Array.from({ length: 50 }, newClientId)).size).toBe(50);
    for (const bad of ["", "short", "x".repeat(65), "has spaces in it, sixteen long", "../../../etc/passwd-and-more", 12345678901234567890, null, undefined, {}]) expect(clientIdOk(bad), String(bad)).toBe(false);
  });
});

describe("what is sent, and by whom", () => {
  it("is only this person's own waiting posts that are due, oldest first", () => {
    const items = [
      item({ id: "second-second-second", createdAt: 2000 }),
      item({ id: "first-first-first-first", createdAt: 1000 }),
      item({ id: "someone-elses-post-here", owner: "them" }),
      item({ id: "no-name-on-this-one-at-all", owner: null }),   // nobody's session sends a post with no name on it
      item({ id: "not-yet-due-not-yet-due", nextTryAt: 9000 }),
      item({ id: "needs-the-person-first", state: "needs-you" }),
      item({ id: "already-published-here", state: "sent" }),
      item({ id: "a-draft-from-offline-pg", kind: "draft", post: null, draft: { headline: "", body: "Seen at the market.", place: "" } }),
    ];
    expect(dueNow(items, "me", 5000).map((due) => due.id)).toEqual(["first-first-first-first", "second-second-second"]);
    expect(dueNow(items, "them", 5000).map((due) => due.id)).toEqual(["someone-elses-post-here"]);
  });

  it("never includes a draft written on the offline page: its files have not been offered the face-blur step", () => {
    const draft = item({ kind: "draft", post: null, draft: { headline: "Market fire", body: "Seen at the market.", place: "Quarry Lane" } });
    expect(dueNow([draft], "me", Date.now())).toEqual([]);
    // (nor one that somehow carries a post's words)
    expect(dueNow([{ ...draft, post: { body: "x", mediaIds: [] } }], "me", Date.now())).toEqual([]);
  });

  it("shows a person their own items and those with no name on them, never someone else's", () => {
    expect(mine({ owner: "me" }, "me")).toBe(true);
    expect(mine({ owner: null }, "me")).toBe(true);
    expect(mine({ owner: null }, null)).toBe(true);
    expect(mine({ owner: "them" }, "me")).toBe(false);
    expect(mine({ owner: "them" }, null)).toBe(false);
  });
});

describe("trying again", () => {
  it("waits longer each time, from half a minute to a quarter of an hour and no longer", () => {
    expect([0, 1, 2, 3].map(retryDelay)).toEqual([30_000, 60_000, 120_000, 240_000]);
    expect(retryDelay(5)).toBe(900_000);
    expect(retryDelay(500)).toBe(900_000);
    expect(retryDelay(-3)).toBe(30_000);
  });

  it("forgets the line about a published report after a few days, and nothing else", () => {
    const now = 10 * SENT_KEPT_MS;
    const old = item({ state: "sent", sentAt: now - SENT_KEPT_MS - 1 });
    const kept = [item({ state: "sent", sentAt: now - 1000 }), item({ createdAt: 0 }), item({ state: "needs-you", createdAt: 0 })];
    expect(forgettable([old, ...kept], now)).toEqual([old]);
  });
});

describe("what the person is told", () => {
  it("names an item by its headline, or by how it starts", () => {
    expect(titleOf(item())).toBe("Bridge closed");
    expect(titleOf(item({ post: { body: `  The   bridge\nwas closed. ${"More. ".repeat(40)}`, mediaIds: [] } }))).toMatch(/^The bridge was closed\. More\..*\.\.\.$/);
    expect(titleOf(item({ post: null, draft: { headline: "", body: "Seen at the market.", place: "" } }))).toBe("Seen at the market.");
    expect(titleOf(item({ post: null, title: "Kept title" }))).toBe("Kept title");
  });

  it("says what is on the device in one sentence, and nothing when there is nothing", () => {
    expect(noticeFor({ waiting: 0, drafts: 0, needsYou: 0 }, true)).toBeNull();
    expect(noticeFor({ waiting: 1, drafts: 0, needsYou: 0 }, true)).toBe("1 report saved on this device will be published when you are back online.");
    expect(noticeFor({ waiting: 2, drafts: 0, needsYou: 0 }, false)).toBe("2 reports saved on this device can be published once you sign in.");
    expect(noticeFor({ waiting: 0, drafts: 1, needsYou: 2 }, true)).toBe("2 reports could not be published and need you; 1 report written offline is waiting for you to finish.");
    const items = [item(), item({ kind: "draft", post: null }), item({ state: "needs-you" }), item({ state: "sent" }), item({ owner: "them" })];
    expect(countsFor(items, "me")).toEqual({ waiting: 1, drafts: 1, needsYou: 1 });
    expect(countsFor(items, null)).toEqual({ waiting: 0, drafts: 0, needsYou: 0 });
  });

  it("opens a saved report in the editor, and a reply where it was a reply; a draft kept from the camera in the camera", () => {
    expect(editHref({ id: "abc-123", post: null })).toBe("/new?draft=abc-123");
    expect(editHref({ id: "abc-123", post: null, draft: { headline: "", body: "The flood.", place: "", clip: true } })).toBe("/capture?draft=abc-123");
    expect(editHref({ id: "abc-123", post: { body: "x", mediaIds: [], parentId: "post 1", challenge: { claimId: "claim&1" } } })).toBe("/new?replyTo=post%201&challenge=claim%261&draft=abc-123");
  });
});

describe("the offline page", () => {
  it("writes into the store the site reads: the same database, version, store and owner key", async () => {
    const page = await readFile(path.join(process.cwd(), "public", "offline.html"), "utf8");
    expect(page).toContain(`OUTBOX_DB = "${OUTBOX_DB}"`);
    expect(page).toContain(`OUTBOX_VERSION = ${OUTBOX_VERSION}`);
    expect(page).toContain(`OUTBOX_STORE = "${OUTBOX_STORE}"`);
    expect(page).toContain(`OUTBOX_OWNER_KEY = "${OUTBOX_OWNER_KEY}"`);
  });

  it("saves what is written there as a draft with every field an item has, never as a post to be sent", async () => {
    const page = await readFile(path.join(process.cwd(), "public", "offline.html"), "utf8");
    const saved = /var item = \{([\s\S]*?)\n      \};/.exec(page)?.[1] ?? "";
    expect(saved).toContain('kind: "draft"');
    expect(saved).toContain("post: null");
    for (const field of Object.keys(item())) expect(saved, field).toMatch(new RegExp(`\\b${field}:`));
  });

  it("does not throw away a report that is half written when the connection returns", async () => {
    const page = await readFile(path.join(process.cwd(), "public", "offline.html"), "utf8");
    expect(page).toMatch(/if \(unsaved\(\)\) \{ \$\("back"\)\.hidden = false; return; \}\s*location\.reload\(\);/);
  });
});
