// The background queue, against a real (temporary) database.
import { beforeEach, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { claimNext, drain, enqueue, runOne } = await import("@/lib/jobs/queue");

beforeEach(async () => {
  await db.job.deleteMany();
});

describe("the queue", () => {
  it("runs jobs oldest first and records that they are done", async () => {
    await enqueue("note", { n: 1 }, { runAt: new Date(Date.now() - 3000) });
    await enqueue("note", { n: 2 }, { runAt: new Date(Date.now() - 2000) });
    await enqueue("note", { n: 3 }, { runAt: new Date(Date.now() - 1000) });
    const seen: number[] = [];
    const ran = await drain({ note: async (payload) => void seen.push(payload.n as number) });
    expect([ran, seen]).toEqual([3, [1, 2, 3]]);
    expect(await db.job.count({ where: { status: "DONE", finishedAt: { not: null } } })).toBe(3);
    expect(await runOne({ note: async () => {} }, "w")).toBe(false);
  });

  it("does not queue the same piece of work twice", async () => {
    expect(await enqueue("factcheck.claim", { claimId: "c1" }, { dedupeKey: "c1:hash" })).toBe(true);
    expect(await enqueue("factcheck.claim", { claimId: "c1" }, { dedupeKey: "c1:hash" })).toBe(false);
    expect(await enqueue("factcheck.claim", { claimId: "c1" }, { dedupeKey: "c1:other-hash" })).toBe(true);
    expect(await enqueue("post.rank", { postId: "p" }, { dedupeKey: "c1:hash" })).toBe(true);   // another kind of work
    expect(await db.job.count()).toBe(3);
  });

  it("leaves a job that is not due yet", async () => {
    await enqueue("later", {}, { runAt: new Date(Date.now() + 60_000) });
    expect(await claimNext("w")).toBeNull();
    expect(await claimNext("w", new Date(Date.now() + 61_000))).not.toBeNull();
  });

  it("gives a job to one worker only", async () => {
    await enqueue("once", {});
    const claims = await Promise.all([claimNext("a"), claimNext("b"), claimNext("c")]);
    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  it("tries a failed job again later, and gives up after its last attempt with the reason kept", async () => {
    await enqueue("flaky", {});
    await db.job.updateMany({ data: { maxAttempts: 3 } });
    const fail = { flaky: async () => { throw new Error("the service is down"); } };
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      expect(await runOne(fail, "w", new Date(Date.now() + 365 * 24 * 3_600_000))).toBe(true);
      const job = await db.job.findFirstOrThrow();
      expect(job.attempts).toBe(attempt);
      expect(job.lastError).toBe("the service is down");
      if (attempt < 3) {
        expect(job.status).toBe("QUEUED");
        expect(job.runAt.getTime()).toBeGreaterThan(Date.now());   // not at once: later
      } else {
        expect(job.status).toBe("FAILED");
      }
    }
  });

  it("succeeds on a later attempt and clears the earlier error", async () => {
    await enqueue("recovers", {});
    let calls = 0;
    const handler = { recovers: async () => { calls += 1; if (calls === 1) throw new Error("first time fails"); } };
    await runOne(handler, "w");
    await runOne(handler, "w", new Date(Date.now() + 3_600_000));
    const job = await db.job.findFirstOrThrow();
    expect([job.status, job.lastError, job.attempts]).toEqual(["DONE", null, 2]);
  });

  it("fails a job nobody knows how to run, without retrying it forever", async () => {
    await enqueue("mystery", {});
    await runOne({}, "w");
    const job = await db.job.findFirstOrThrow();
    expect(job.status).toBe("FAILED");
    expect(job.lastError).toMatch(/no handler/);
  });

  it("gives back a job whose worker died", async () => {
    await enqueue("abandoned", {});
    const first = await claimNext("dead-worker");
    expect(first).not.toBeNull();
    expect(await claimNext("other")).toBeNull();   // still held
    const later = new Date(Date.now() + 11 * 60_000);
    const again = await claimNext("other", later);
    expect(again?.id).toBe(first?.id);
  });
});
