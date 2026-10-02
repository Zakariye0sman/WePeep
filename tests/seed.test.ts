// The demo data: that it loads through the real code, covers every badge, and is plainly fictional.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-seed-storage-"));
const { db } = await import("@/lib/db");
const { seedDemoData } = await import("../prisma/seed");
const { CLAIM_STATUSES, deriveStatus } = await import("@/lib/claims/status");
const { breakdown: breakdownSchema } = await import("@/lib/factcheck/schema");
const { feed } = await import("@/lib/posts/queries");

describe("the demo data", () => {
  it("loads, once", async () => {
    const lines: string[] = [];
    expect(await seedDemoData((line) => lines.push(line))).toBe(true);
    expect(lines.join("\n")).toMatch(/fictional/);
    const posts = await db.post.count();
    expect(await seedDemoData(() => {})).toBe(false);
    expect(await db.post.count()).toBe(posts);
  }, 120_000);

  it("shows every badge", async () => {
    const statuses = new Set((await db.claim.findMany({ select: { status: true } })).map((claim) => claim.status));
    expect([...statuses].sort()).toEqual([...CLAIM_STATUSES].sort());
    expect(await db.factCheck.count({ where: { rating: "INSUFFICIENT_EVIDENCE", supersededAt: null } })).toBeGreaterThan(0);
  });

  it("gives every claim an analysis that the page can show, and leaves no work queued", async () => {
    const claims = await db.claim.findMany({ select: { id: true, factChecks: { where: { supersededAt: null }, select: { breakdown: true, provider: true } } } });
    for (const claim of claims) {
      expect(claim.factChecks).toHaveLength(1);
      expect(claim.factChecks[0].provider).toBe("seed");   // (shown as demo data, not as an AI's work)
      expect(breakdownSchema.safeParse(claim.factChecks[0].breakdown).success).toBe(true);
    }
    expect(await db.job.count({ where: { status: "QUEUED" } })).toBe(0);
  });

  it("counts same-owner outlets and a repeated wire story as one source each", async () => {
    const counts = async (sentence: string) => {
      const claim = await db.claim.findFirstOrThrow({ where: { text: { startsWith: sentence } }, select: { independentSourceCount: true, status: true, _count: { select: { evidence: true } } } });
      return [claim._count.evidence, claim.independentSourceCount, claim.status];
    };
    expect(await counts("Holloway council voted")).toEqual([3, 2, "CORROBORATED"]);
    expect(await counts("The harbour ferry will not run")).toEqual([2, 1, "SUPPORTED"]);
    expect(await counts("The operator blames")).toEqual([1, 0, "UNSUPPORTED"]);   // an opinion piece is not a source
  });

  it("includes a badge the analysis lowered, never one it raised", async () => {
    const claims = await db.claim.findMany({
      select: {
        status: true,
        evidence: { select: { id: true, type: true, sourceId: true, submittedById: true, source: { select: { groupId: true } } } },
        counterEvidence: { select: { id: true, type: true, sourceId: true, submittedById: true, source: { select: { groupId: true } } } },
      },
    });
    const STANDING: Record<string, number> = { CONTRADICTED: 0, UNSUPPORTED: 1, DISPUTED: 2, SUPPORTED: 3, CORROBORATED: 4 };
    type Row = (typeof claims)[number]["evidence"][number];
    const origin = (row: Row) => ({ id: row.id, type: row.type, sourceId: row.sourceId, sourceGroupId: row.source?.groupId ?? null, submittedById: row.submittedById });
    let lowered = 0;
    for (const claim of claims) {
      const byEvidence = deriveStatus({ evidence: claim.evidence.map(origin), counterEvidence: claim.counterEvidence.map(origin) }).status;
      expect(STANDING[claim.status]).toBeLessThanOrEqual(STANDING[byEvidence]);
      if (STANDING[claim.status] < STANDING[byEvidence]) lowered += 1;
    }
    expect(lowered).toBeGreaterThan(0);
  });

  it("includes a challenge, a removed post, and flags on a Breakdown in each state", async () => {
    expect(await db.post.count({ where: { challengesClaimId: { not: null } } })).toBeGreaterThanOrEqual(2);
    expect(await db.post.count({ where: { removalReason: "SPAM" } })).toBe(1);
    const states = (await db.flag.findMany({ where: { kind: "BREAKDOWN_WRONG" }, select: { status: true } })).map((flag) => flag.status).sort();
    expect(states).toEqual(["OPEN", "REJECTED", "UPHELD"]);
    expect(await db.factCheck.count({ where: { supersededAt: { not: null } } })).toBe(1);
    expect(await db.evidence.count({ where: { linkedPostId: { not: null } } })).toBeGreaterThanOrEqual(2);   // footage cited as evidence
    expect(await db.mediaAsset.count({ where: { status: "READY", metadataStripped: true } })).toBe(1);
  });

  it("is fictional: every address is a .example one", async () => {
    const urls = [
      ...(await db.evidence.findMany({ where: { url: { not: null } }, select: { url: true } })),
      ...(await db.counterEvidence.findMany({ where: { url: { not: null } }, select: { url: true } })),
    ].map((row) => new URL(row.url!).hostname);
    expect(urls.length).toBeGreaterThan(10);
    expect(urls.every((host) => host.endsWith(".example"))).toBe(true);
    const emails = (await db.user.findMany({ select: { email: true } })).map((user) => user.email);
    expect(emails.every((email) => email.endsWith(".example"))).toBe(true);
  });

  it("does not let the most-liked post into the evidence-ranked feed", async () => {
    const liked = await db.post.findFirstOrThrow({ orderBy: { votes: { _count: "desc" } }, select: { id: true, claims: { select: { id: true } } } });
    expect(liked.claims).toHaveLength(0);
    const best = await feed({ tab: "corroborated" });
    expect(best.posts.length).toBeGreaterThan(0);
    expect(best.posts.map((post) => post.id)).not.toContain(liked.id);
    expect((await feed({ tab: "breaking" })).posts.map((post) => post.id)).toContain(liked.id);   // (it is still breaking news)
  });
});
