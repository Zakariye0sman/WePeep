// The demo data: that it loads through the real code, covers every badge, and is plainly fictional.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-seed-storage-"));
const { db } = await import("@/lib/db");
const { seedDemoData, removeDemoData } = await import("../prisma/seed");
const { CLAIM_STATUSES, deriveStatus } = await import("@/lib/claims/status");
const { breakdown: breakdownSchema } = await import("@/lib/factcheck/schema");
const { feed } = await import("@/lib/posts/queries");
const { WIDE_FEED_THRESHOLD } = await import("@/lib/posts/ranking");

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

  it("does not let likes carry the most-liked post into the wide feeds", async () => {
    const liked = await db.post.findFirstOrThrow({ orderBy: { votes: { _count: "desc" } }, select: { id: true, visibilityScore: true, claims: { select: { id: true } } } });
    expect(liked.claims).toHaveLength(0);
    expect(liked.visibilityScore).toBeLessThan(WIDE_FEED_THRESHOLD);
    expect(await db.post.count({ where: { visibilityScore: { gte: WIDE_FEED_THRESHOLD } } })).toBeGreaterThan(0);
    expect((await feed({ tab: "breaking" })).posts.map((post) => post.id)).toContain(liked.id);   // (it is still breaking news)
  });

  it("can be taken out again, leaving nothing behind and nothing real touched", async () => {
    // someone real has arrived meanwhile, posted from one of the invented places, and cited an invented post
    const real = await db.user.create({ data: { email: "real.person@example.test", username: "real_person" }, select: { id: true } });
    const { createPost } = await import("@/lib/posts/create");
    const footage = await db.post.findFirstOrThrow({ where: { type: "FOOTAGE" }, select: { id: true } });
    const body = "The ferry is running again today.";
    const mine = await createPost(real.id, {
      type: "REPORT",
      headline: "Ferry running again",
      body,
      place: "Port Merrin",
      claims: [{ start: 0, end: body.length, evidence: [{ type: "NEWS_ARTICLE", url: "https://a-real-paper.example.org/ferry" }, { type: "FOOTAGE", linkedPostId: footage.id }] }],
    });

    expect(await removeDemoData(() => {})).toBe(7);
    expect(await db.user.count({ where: { email: { endsWith: ".prosophic.example" } } })).toBe(0);
    expect((await db.post.findMany({ select: { id: true } })).map((post) => post.id)).toEqual([mine.id]);
    expect(await db.mediaAsset.count()).toBe(0);
    expect(await db.factCheck.count()).toBe(0);
    expect(await db.flag.count()).toBe(0);
    expect((await db.location.findMany({ select: { slug: true } })).map((place) => place.slug)).toEqual(["port-merrin"]);   // in use by a real post
    expect(await db.topic.count()).toBe(0);
    expect(await db.sourceGroup.count()).toBe(0);
    expect((await db.source.findMany({ where: { domain: { not: null } }, select: { domain: true } })).map((source) => source.domain)).toEqual(["a-real-paper.example.org"]);
    // the real person's claim is rated on what is left: their own link
    const claim = await db.claim.findFirstOrThrow({ where: { postId: mine.id }, include: { evidence: true } });
    expect([claim.evidence.length, claim.status]).toEqual([1, "SUPPORTED"]);
    expect(await removeDemoData(() => {})).toBe(0);
  }, 120_000);

  it("refuses to load into a live site", async () => {
    const before = process.env.NODE_ENV;
    try {
      (process.env as Record<string, string>).NODE_ENV = "production";
      const lines: string[] = [];
      expect(await seedDemoData((line) => lines.push(line))).toBe(false);
      expect(lines.join(" ")).toMatch(/not loaded into a live site/);
      expect(await db.user.count({ where: { email: { endsWith: ".prosophic.example" } } })).toBe(0);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = before;
    }
  });
});
