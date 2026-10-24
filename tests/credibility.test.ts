// Where a post comes from (lib/posts/credibility.ts; the owner, 22 October 2026: "distinguish verified reporting from
// unverified eyewitness submissions. Give users tools to report misinformation ... and identify AI-generated or edited
// media when possible"). Against a real (temporary) database. What must hold: a post says who reported it (a verified
// reporter or an unverified eyewitness); it says it was made with AI when its author or a moderator says so, or its
// file's own Content Credentials do (when their signature holds), and nobody else can say so for them; a post reported
// as false or misleading is never taken down for it: its claims are checked again at once, and a moderator who upholds
// the report adds context, shown with it, and its author is told. The people are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { setAiMade } = await import("@/lib/posts/manage");
const { FlagError, raiseFlag, resolveFlag } = await import("@/lib/moderation");
const { madeWithAi, reporterLabel } = await import("@/lib/posts/credibility");

let author: string, reader: string;
let moderator: { id: string; role: string };
beforeAll(async () => {
  const make = (name: string, role: "USER" | "MODERATOR" = "USER") => db.user.create({ data: { email: `${name}@example.test`, username: name, role }, select: { id: true } });
  author = (await make("field_writer")).id;
  reader = (await make("close_reader")).id;
  moderator = { id: (await make("context_desk", "MODERATOR")).id, role: "MODERATOR" };
});

let made = 0;
async function report(extra: Record<string, unknown> = {}) {
  made += 1;
  const sentence = `The ferry did not run on Tuesday, sailing ${made}.`;   // (each its own: the same post twice is refused)
  const { id } = await createPost(author, { type: "REPORT", headline: `No ferry (${made})`, body: sentence, place: "Ferry Row", claims: [{ start: 0, end: sentence.length, evidence: [] }], ...extra });
  return id;
}

describe("who reported it, and how", () => {
  it("is a verified reporter, or an unverified eyewitness", () => {
    expect(reporterLabel("Reporter at the Harbour Gazette")).toMatchObject({ verified: true, words: "Verified reporter" });
    expect(reporterLabel(null)).toMatchObject({ verified: false, words: "Unverified eyewitness" });
  });

  it("says it was made with AI as its author or its file's credentials say, never a file whose signature fails", () => {
    const credentials = (source: string, state = "valid") => ({ provenance: { state, signer: null, generator: null, source, actions: [], signedAt: null } });
    expect(madeWithAi({ aiMade: true, media: [] })).toBe(true);
    expect(madeWithAi({ aiMade: false, media: [credentials("ai")] })).toBe(true);
    expect(madeWithAi({ aiMade: false, media: [credentials("partly-ai")] })).toBe(true);
    expect(madeWithAi({ aiMade: false, media: [credentials("capture")] })).toBe(false);
    expect(madeWithAi({ aiMade: false, media: [credentials("ai", "invalid")] })).toBe(false);
    expect(madeWithAi({ aiMade: false, media: [{ provenance: null }, { provenance: "nonsense" }] })).toBe(false);
  });

  it("keeps its author's word that it was made with AI, which only they or a moderator can change", async () => {
    const said = await report({ aiMade: true });
    expect((await db.post.findUniqueOrThrow({ where: { id: said } })).aiMade).toBe(true);
    const plain = await report();
    await expect(setAiMade(reader, plain, true)).rejects.toBeInstanceOf(PostError);
    expect(await setAiMade(moderator.id, plain, true)).toBe(true);
    expect(await setAiMade(author, plain, false)).toBe(false);
  });
});

describe("a post reported as false or misleading", () => {
  it("stays up: its claims are checked again at once, and a moderator who upholds it adds context and its author is told", async () => {
    const postId = await report();
    const claim = await db.claim.findFirstOrThrow({ where: { postId } });
    const flag = await raiseFlag(reader, { kind: "MISLEADING", postId, reason: "The ferry ran; the timetable says so." });
    expect(await db.job.count({ where: { dedupeKey: `${claim.id}:misleading:${flag.id}` } })).toBe(1);

    await resolveFlag(moderator, { flagId: flag.id, upheld: true, resolution: "The operator's timetable shows the ferry ran on Tuesday morning." });
    const after = await db.post.findUniqueOrThrow({ where: { id: postId } });
    expect([after.removedAt, after.removalReason, after.contextNote]).toEqual([null, null, "The operator's timetable shows the ferry ran on Tuesday morning."]);
    expect(after.contextAt).not.toBeNull();
    expect(await db.notification.count({ where: { userId: author, kind: "CONTEXT_ADDED", postId } })).toBe(1);
    expect(await db.notification.count({ where: { userId: author, kind: "POST_REMOVED", postId } })).toBe(0);
  });

  it("adds nothing when the report is not upheld, and is never a way to report a private message", async () => {
    const postId = await report();
    const flag = await raiseFlag(reader, { kind: "MISLEADING", postId, reason: "I think this is wrong somehow." });
    await resolveFlag(moderator, { flagId: flag.id, upheld: false, resolution: "Nothing shows the ferry ran: the report stands as it is." });
    expect((await db.post.findUniqueOrThrow({ where: { id: postId } })).contextNote).toBeNull();
    await expect(raiseFlag(reader, { kind: "MISLEADING", messageId: "some-message", reason: "This message is misleading." })).rejects.toBeInstanceOf(FlagError);
  });
});
