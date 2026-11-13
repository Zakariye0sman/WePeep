// Labels and verification (docs/features/verification.md): every post's label and its rules (lib/posts/labels.ts,
// lib/posts/status.ts), verifiers, their decisions and appeals (lib/posts/verification.ts), "I saw this too"
// (lib/posts/corroboration.ts), how well supported a post is (lib/posts/confidence.ts), where footage was made and who
// posted it first (lib/posts/capture.ts, lib/media/originals.ts), corrections and who is told of them
// (lib/posts/corrections.ts, lib/posts/changes.ts), and the question before sharing. Against a real (temporary)
// database. Places and people are fictional.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-verification-"));
delete process.env.C2PA_SIGN_CERT;
delete process.env.C2PA_SIGN_KEY;
const { db } = await import("@/lib/db");
const { labelWords, postLabel, worsened } = await import("@/lib/posts/labels");
const { refreshPostStatus } = await import("@/lib/posts/status");
const { VerificationError, appeal, cleanSources, decide, decideAppeal, decisionsOn, verificationQueue, verifierKind, withdraw } = await import("@/lib/posts/verification");
const { toggleCorroborate, witnessesOf } = await import("@/lib/posts/corroboration");
const { confidence, confidenceOf } = await import("@/lib/posts/confidence");
const { ON_SCENE_METRES, captureLabel, metresBetween, roughDistance } = await import("@/lib/posts/capture");
const { WATCHED_DAYS, WATCHED_MOST, changeWords, changesToTell, keptWatched } = await import("@/lib/posts/changes");
const { recentChanges, whoShared } = await import("@/lib/posts/corrections");
const { creditOriginals, firstPostedIn, sourceChain } = await import("@/lib/media/originals");
const { createPost } = await import("@/lib/posts/create");
const { editPost } = await import("@/lib/posts/manage");
const { toggleLike, toggleRepost } = await import("@/lib/posts/votes");
const { saveUpload } = await import("@/lib/media/upload");
const { resetLimits } = await import("@/lib/moderation/limits");
const { shareWarning } = await import("@/components/posts/share-button");

const DAY = 86_400_000;
let made = 0;
/** Someone with an account, made a week ago. */
async function person(name: string, data: Record<string, unknown> = {}): Promise<string> {
  made += 1;
  const username = `${name}_${made}`;
  return (await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 7 * DAY), ...data } as never, select: { id: true } })).id;
}
let words = 0;
/** A report with words of its own. */
async function report(authorId: string, extra: Record<string, unknown> = {}): Promise<string> {
  words += 1;
  const post = await createPost(authorId, { type: "REPORT", headline: `Footbridge closed at Alder Quay, report ${words}`, body: `Barriers went up across the footbridge at ${words} minutes past nine.`, place: "Alder Quay", ...extra });
  return post.id;
}
const photo = (shade = 40) => sharp({ create: { width: 48, height: 32, channels: 3, background: { r: shade, g: 90, b: 60 } } }).jpeg().toBuffer();
const labelOf = async (postId: string) => (await db.post.findUniqueOrThrow({ where: { id: postId }, select: { status: true } })).status;
const told = (userId: string, kind: string, postId?: string) => db.notification.count({ where: { userId, kind: kind as never, ...(postId ? { postId } : {}) } });
/** Gives a post's claims these badges, as the evidence would, and works its label out again. */
async function badges(postId: string, statuses: string[]) {
  const claims = await db.claim.findMany({ where: { postId }, orderBy: { position: "asc" }, select: { id: true } });
  for (const [at, claim] of claims.entries()) await db.claim.update({ where: { id: claim.id }, data: { status: statuses[at] as never } });
  await refreshPostStatus(postId);
}

describe("a post's label", () => {
  it("follows a standing verifier's decision first, then its claims' badges, and nothing else", () => {
    const claims = (...statuses: string[]) => statuses.map((status) => ({ status }));
    expect(postLabel({ verdict: null, claims: [] })).toBe("UNVERIFIED");
    expect(postLabel({ verdict: null, claims: claims("SUPPORTED") })).toBe("UNVERIFIED");
    expect(postLabel({ verdict: null, claims: claims("SUPPORTED", "CORROBORATED") })).toBe("VERIFIED");
    expect(postLabel({ verdict: null, claims: claims("CORROBORATED", "UNSUPPORTED") })).toBe("UNVERIFIED");
    expect(postLabel({ verdict: null, claims: claims("CORROBORATED", "DISPUTED") })).toBe("DISPUTED");
    expect(postLabel({ verdict: null, claims: claims("CORROBORATED", "CONTRADICTED") })).toBe("DISPUTED");
    expect(postLabel({ verdict: null, claims: claims("CONTRADICTED", "CONTRADICTED") })).toBe("FALSE");
    expect(postLabel({ verdict: null, claims: claims("CORROBORATED"), contextNote: "The photo is from 2019." })).toBe("DISPUTED");
    expect(postLabel({ verdict: "VERIFIED", claims: claims("CONTRADICTED") })).toBe("VERIFIED");
    expect(postLabel({ verdict: "FALSE", claims: claims("CORROBORATED") })).toBe("FALSE");
  });

  it("says Opinion for an opinion nobody has found disputed or false", () => {
    expect(labelWords("UNVERIFIED", "OPINION")).toBe("Opinion");
    expect(labelWords("VERIFIED", "OPINION")).toBe("Opinion");
    expect(labelWords("DISPUTED", "OPINION")).toBe("Disputed");
    expect(labelWords("FALSE", "OPINION")).toBe("False");
    expect(labelWords("UNVERIFIED", null)).toBe("Unverified");
    expect(labelWords("VERIFIED", "FIRSTHAND")).toBe("Verified");
  });

  it("counts as worse news only when it is now Disputed or False", () => {
    expect(worsened("UNVERIFIED", "DISPUTED")).toBe(true);
    expect(worsened("VERIFIED", "FALSE")).toBe(true);
    expect(worsened("DISPUTED", "FALSE")).toBe(true);
    expect(worsened("VERIFIED", "UNVERIFIED")).toBe(false);
    expect(worsened("FALSE", "DISPUTED")).toBe(false);
    expect(worsened("UNVERIFIED", "VERIFIED")).toBe(false);
  });

  it("never moves for popularity: liked, reposted and witnessed by many, a post with nothing behind it says Unverified", async () => {
    resetLimits();
    const author = await person("popular");
    const postId = await report(author);
    for (let one = 0; one < 12; one += 1) {
      const fan = await person("fan");
      await toggleLike(fan, postId);
      await toggleRepost(fan, postId);
      await toggleCorroborate(fan, postId, 40);
    }
    await refreshPostStatus(postId);
    expect(await labelOf(postId)).toBe("UNVERIFIED");
    expect((await witnessesOf(postId)).witnesses).toBe(12);
  });

  it("is kept up to date as its claims' badges change, and tells the people who shared it when it gets worse", async () => {
    resetLimits();
    const author = await person("reporter");
    const liker = await person("liker");
    const saver = await person("saver");
    const postId = await report(author, { claims: [{ start: 0, end: 20, evidence: [] }] });
    await toggleLike(liker, postId);
    await db.save.create({ data: { userId: saver, postId } });
    await badges(postId, ["CORROBORATED"]);
    expect(await labelOf(postId)).toBe("VERIFIED");
    expect(await told(liker, "CORRECTION", postId)).toBe(0);   // (better news tells nobody)
    await badges(postId, ["CONTRADICTED"]);
    expect(await labelOf(postId)).toBe("FALSE");
    expect(await told(liker, "CORRECTION", postId)).toBe(1);
    expect(await told(saver, "CORRECTION", postId)).toBe(1);
    expect(await told(author, "CORRECTION", postId)).toBe(0);   // (its reporter is not told of their own post this way)
  });
});

describe("verifiers", () => {
  it("are given the role, or are moderators and administrators", () => {
    expect(verifierKind({ id: "a", role: "USER", verifierAs: null })).toBeNull();
    expect(verifierKind({ id: "a", role: "USER", verifierAs: "NEWSROOM" })).toBe("NEWSROOM");
    expect(verifierKind({ id: "a", role: "MODERATOR", verifierAs: null })).toBe("REVIEWER");
    expect(verifierKind({ id: "a", role: "ADMIN", verifierAs: "COMMUNITY" })).toBe("COMMUNITY");
  });

  it("take only links as sources, at most five", () => {
    expect(cleanSources([" https://example.test/a ", "", "http://example.test/b"])).toEqual(["https://example.test/a", "http://example.test/b"]);
    expect(() => cleanSources(["javascript:alert(1)"])).toThrow(VerificationError);
    expect(() => cleanSources(["not a link"])).toThrow(VerificationError);
    expect(() => cleanSources(Array.from({ length: 6 }, (_, at) => `https://example.test/${at}`))).toThrow(/at most 5/);
  });

  it("label a post, saying what they checked; the label follows and its reporter is told; a later decision replaces it", async () => {
    const author = await person("reported");
    const checker = await person("checker", { verifierAs: "COMMUNITY" });
    const other = await person("newsroom", { verifierAs: "NEWSROOM" });
    const nobody = await person("nobody");
    const postId = await report(author);
    await expect(decide(nobody, postId, "VERIFIED", "I looked at it closely.")).rejects.toThrow(/Only a verifier/);
    await expect(decide(checker, postId, "VERIFIED", "short")).rejects.toThrow(/in a sentence/);
    expect(await decide(checker, postId, "VERIFIED", "Matched the council's closure notice and two photos.", ["https://example.test/notice"])).toBe("VERIFIED");
    expect(await labelOf(postId)).toBe("VERIFIED");
    expect(await told(author, "VERDICT", postId)).toBe(1);
    expect(await decide(other, postId, "DISPUTED", "The notice is for a different bridge on the same quay.")).toBe("DISPUTED");
    const decisions = await decisionsOn(postId);
    expect(decisions.map((decision) => [decision.verdict, decision.withdrawnAt === null])).toEqual([["DISPUTED", true], ["VERIFIED", false]]);
    expect(decisions[1].sources).toEqual(["https://example.test/notice"]);
  });

  it("never label their own post", async () => {
    const verifier = await person("self", { verifierAs: "REVIEWER" });
    const postId = await report(verifier);
    await expect(decide(verifier, postId, "VERIFIED", "I was there and I saw it myself.")).rejects.toThrow(/own post/);
  });

  it("can withdraw a decision: the evidence decides again", async () => {
    const author = await person("withdrawn");
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const postId = await report(author);
    await decide(checker, postId, "FALSE", "The photo was taken in another city in 2019.");
    expect(await labelOf(postId)).toBe("FALSE");
    expect(await withdraw(checker, postId)).toBe("UNVERIFIED");
    expect(await labelOf(postId)).toBe("UNVERIFIED");
  });

  it("see appeals first, then recent reports nobody decided on, the most witnessed first, never opinions", async () => {
    resetLimits();
    const author = await person("queued");
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const quiet = await report(author);
    const witnessed = await report(author);
    const opinion = await report(author, { stance: "OPINION" });
    const decided = await report(author);
    await decide(checker, decided, "VERIFIED", "Matched the council's closure notice.");
    for (let one = 0; one < 3; one += 1) await toggleCorroborate(await person("witness"), witnessed);
    const { waiting } = await verificationQueue();
    const ids = waiting.map((post) => post.id);
    expect(ids).toContain(quiet);
    expect(ids.indexOf(witnessed)).toBeLessThan(ids.indexOf(quiet));
    expect(ids).not.toContain(opinion);
    expect(ids).not.toContain(decided);
  });
});

describe("appeals", () => {
  it("are the reporter's against Disputed or False, one at a time with anyone's; another verifier decides, and the reporter is told", async () => {
    const author = await person("appealing");
    const first = await person("first", { verifierAs: "REVIEWER" });
    const second = await person("second", { verifierAs: "COMMUNITY" });
    const stranger = await person("stranger");
    const postId = await report(author);
    await expect(appeal(author, postId, "It is right, and here is why it is right.")).rejects.toThrow(/Disputed or False/);
    await decide(first, postId, "DISPUTED", "The closure was lifted before the time given.");
    const appealId = await appeal(author, postId, "The closure notice says it lasts until noon: link attached in the post.");
    await expect(appeal(author, postId, "And again, the label is still wrong.")).rejects.toThrow(/looked at again already/);
    // (someone else may challenge it too, but not while it is being looked at)
    await expect(appeal(stranger, postId, "This label is wrong, I know the area.")).rejects.toThrow(/looked at again already/);
    await expect(decideAppeal(first, appealId, true, "Looked again and I was right the first time.")).rejects.toThrow(/did not make the decision/);
    await decideAppeal(second, appealId, true, "The notice does say noon: the label was wrong.", "VERIFIED");
    expect(await labelOf(postId)).toBe("VERIFIED");
    expect(await told(author, "APPEAL_DECIDED", postId)).toBe(1);
    await expect(decideAppeal(second, appealId, false, "Deciding it a second time.")).rejects.toThrow(/decided already/);
    // (and its history says how it went, oldest first: the verifier's decision, then the review that overturned it)
    const history = await db.labelChange.findMany({ where: { postId }, orderBy: { createdAt: "asc" }, select: { from: true, to: true, why: true } });
    expect(history).toEqual([
      { from: "UNVERIFIED", to: "DISPUTED", why: "verifier" },
      { from: "DISPUTED", to: "VERIFIED", why: "verifier" },
    ]);
    // (a decided label overturned: the post says Corrected)
    expect((await db.post.findUniqueOrThrow({ where: { id: postId } })).correctedAt).not.toBeNull();
  });

  it("can be asked by anyone else against a decided label (a challenge), never decided by its reporter or the one who asked", async () => {
    resetLimits();
    const author = await person("challenged");
    const reader = await person("reader");
    const first = await person("first", { verifierAs: "REVIEWER" });
    const second = await person("second", { verifierAs: "REVIEWER" });
    const postId = await report(author);
    // (an Unverified label is answered with evidence, not a challenge; the reporter cannot appeal a Verified one)
    await expect(appeal(reader, postId, "I do not think this is right at all.")).rejects.toThrow(/Verified, Disputed or False/);
    await decide(first, postId, "VERIFIED", "Two newsrooms confirm the closure this morning.");
    await expect(appeal(author, postId, "It is right, I am only checking.")).rejects.toThrow(/Disputed or False/);
    const challengeId = await appeal(reader, postId, "The council reopened it at nine: their notice is at the link.");
    await expect(decideAppeal(first, challengeId, true, "Looking at my own decision.")).rejects.toThrow(/did not make the decision/);
    await decideAppeal(second, challengeId, true, "The council's notice says it reopened at nine.", "DISPUTED");
    expect(await labelOf(postId)).toBe("DISPUTED");
    expect(await told(reader, "APPEAL_DECIDED", postId)).toBe(1);
    expect((await db.post.findUniqueOrThrow({ where: { id: postId } })).correctedAt).not.toBeNull();
  });
});

describe("a correction", () => {
  it("of a label is kept in its history with why, and only the overturning of a decided one makes the post Corrected", async () => {
    const author = await person("history");
    const first = await person("first", { verifierAs: "REVIEWER" });
    const postId = await report(author);
    await decide(first, postId, "VERIFIED", "A council notice confirms it.");
    expect((await db.post.findUniqueOrThrow({ where: { id: postId } })).correctedAt).toBeNull();   // (Unverified to Verified: not a correction)
    const change = await db.labelChange.findFirstOrThrow({ where: { postId } });
    expect(change).toMatchObject({ from: "UNVERIFIED", to: "VERIFIED", why: "verifier", note: "A council notice confirms it." });
  });

  it("not upheld leave the label as it was", async () => {
    const author = await person("rejected");
    const first = await person("first", { verifierAs: "REVIEWER" });
    const second = await person("second", { verifierAs: "REVIEWER" });
    const postId = await report(author);
    await decide(first, postId, "FALSE", "The footage is from a different year, by its weather.");
    const appealId = await appeal(author, postId, "It was filmed this morning, I was there myself.");
    await decideAppeal(second, appealId, false, "The same footage was online two years ago.");
    expect(await labelOf(postId)).toBe("FALSE");
    expect((await db.appeal.findUniqueOrThrow({ where: { id: appealId } })).status).toBe("REJECTED");
  });
});

describe("“I saw this too”", () => {
  it("is someone else's to say, on a report (not an opinion), once; said again it is taken back; the reporter is told once", async () => {
    resetLimits();
    const author = await person("seen");
    const witness = await person("witness");
    const postId = await report(author);
    const opinion = await report(author, { stance: "OPINION" });
    expect(await toggleCorroborate(author, postId)).toBe(false);
    expect(await toggleCorroborate(witness, opinion)).toBe(false);
    expect(await toggleCorroborate(witness, postId, 120.4)).toBe(true);
    expect((await db.vote.findFirstOrThrow({ where: { userId: witness, postId, kind: "CORROBORATE" } })).distance).toBe(120);
    expect(await witnessesOf(postId)).toEqual({ witnesses: 1, onScene: 1 });
    expect(await toggleCorroborate(witness, postId)).toBe(false);
    expect(await toggleCorroborate(witness, postId, 999_999)).toBe(true);   // (too far to believe: no distance is kept)
    expect(await witnessesOf(postId)).toEqual({ witnesses: 1, onScene: 0 });
    expect(await told(author, "CORROBORATED", postId)).toBe(1);
  });
});

describe("how well supported a post is", () => {
  it("counts sources, witnesses (more on scene) and other angles, bounded by the label", () => {
    expect(confidence({ status: "UNVERIFIED", sources: 0, witnesses: 0, onScene: 0, angles: 0 })).toEqual({ score: 0, words: "Little support yet", parts: [] });
    const some = confidence({ status: "UNVERIFIED", sources: 1, witnesses: 3, onScene: 1, angles: 1 });
    expect(some.score).toBe(22 + 12 + 2 * 4 + 10);
    expect(some.words).toBe("Well supported");
    expect(some.parts).toEqual(["1 independent source", "3 witnesses (1 on scene)", "1 other angle"]);
    expect(confidence({ status: "UNVERIFIED", sources: 9, witnesses: 9, onScene: 9, angles: 9 }).score).toBe(100);
    expect(confidence({ status: "VERIFIED", sources: 0, witnesses: 0, onScene: 0, angles: 0 }).score).toBe(80);
    expect(confidence({ status: "DISPUTED", sources: 5, witnesses: 0, onScene: 0, angles: 0 }).score).toBe(45);
    expect(confidence({ status: "FALSE", sources: 5, witnesses: 5, onScene: 5, angles: 5 })).toMatchObject({ score: 0, words: "Shown to be false" });
  });

  it("counts other people's footage under it or quoting it as other angles, not its reporter's own", async () => {
    resetLimits();
    const author = await person("angled");
    const other = await person("angle");
    const postId = await report(author);
    const picture = await saveUpload(other, await photo(70));
    await createPost(other, { type: "DEBATE", parentId: postId, body: "From the other bank, a minute later.", mediaIds: [picture.id] });
    const own = await saveUpload(author, await photo(90));
    await createPost(author, { type: "DEBATE", parentId: postId, body: "Another of mine from the same spot.", mediaIds: [own.id] });
    expect((await confidenceOf(postId))?.parts).toEqual(["1 other angle"]);
  });
});

describe("where footage was made", () => {
  it("works out distances and says them roughly", () => {
    expect(metresBetween({ latitude: 51.5, longitude: -0.12 }, { latitude: 51.5, longitude: -0.12 })).toBe(0);
    expect(Math.round(metresBetween({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 }) / 1000)).toBe(111);
    expect(roughDistance(40)).toBe("100 m");
    expect(roughDistance(449)).toBe("400 m");
    expect(roughDistance(960)).toBe("1 km");
    expect(roughDistance(1540)).toBe("1.5 km");
    expect(roughDistance(12_400)).toBe("12 km");
  });

  it("says On scene only when every file was recorded in the app near the place, and Uploaded when any was chosen from a phone", () => {
    const file = (capturedInApp: boolean | null, capturedDistance: number | null, kind = "VIDEO") => ({ kind, capturedInApp, capturedDistance });
    expect(captureLabel([])).toBeNull();
    expect(captureLabel([file(false, null, "DOCUMENT")])).toBeNull();
    expect(captureLabel([file(null, null)])).toBeNull();
    expect(captureLabel([file(true, 50), file(true, ON_SCENE_METRES)])?.words).toBe("On scene");
    expect(captureLabel([file(true, 50), file(true, 2_300)])?.words).toBe("Recorded 2.3 km away");
    expect(captureLabel([file(true, 50), file(true, null)])?.words).toBe("Recorded in app");
    expect(captureLabel([file(true, 50), file(false, null)])?.words).toBe("Uploaded, not recorded in app");
  });

  it("keeps what the app's camera said of each file, and marks every other file as uploaded", async () => {
    const author = await person("camera");
    const recorded = await saveUpload(author, await photo(20));
    const chosen = await saveUpload(author, await photo(30));
    const postId = await report(author, { mediaIds: [recorded.id, chosen.id], capture: { [recorded.id]: { inApp: true, distance: 80 } } });
    const files = await db.mediaAsset.findMany({ where: { postId }, select: { id: true, capturedInApp: true, capturedDistance: true } });
    expect(files.find((one) => one.id === recorded.id)).toMatchObject({ capturedInApp: true, capturedDistance: 80 });
    expect(files.find((one) => one.id === chosen.id)).toMatchObject({ capturedInApp: false, capturedDistance: null });
  });

  it("credits whoever posted the same file first, also when it was downloaded from here and posted again", async () => {
    resetLimits();
    const first = await person("original");
    const copier = await person("copier");
    const again = await person("again");
    const bytes = await photo(110);
    const theirs = await saveUpload(first, bytes);
    const originalPost = await report(first, { mediaIds: [theirs.id] });
    const copy = await saveUpload(copier, bytes);
    const copiedPost = await report(copier, { mediaIds: [copy.id] });
    expect((await firstPostedIn(copiedPost))?.id).toBe(originalPost);
    // (a copy of the file as published here, downloaded and posted again)
    const stored = await db.mediaAsset.findUniqueOrThrow({ where: { id: theirs.id }, select: { storageKey: true } });
    const { getStorage } = await import("@/lib/storage");
    const downloaded = await getStorage().get(stored.storageKey);
    const reposted = await saveUpload(again, downloaded!);
    const repostedPost = await report(again, { mediaIds: [reposted.id] });
    expect((await firstPostedIn(repostedPost))?.id).toBe(originalPost);
    expect(await firstPostedIn(originalPost)).toBeNull();
    expect(await creditOriginals(originalPost)).toBe(0);
    const chain = await sourceChain(copiedPost);
    expect(chain.first?.id).toBe(originalPost);
  });
});

describe("corrections", () => {
  it("are said on the post, and told to the people who shared it, not to its reporter", async () => {
    resetLimits();
    const author = await person("correcting");
    const sharer = await person("sharer");
    const stranger = await person("stranger");
    const postId = await report(author);
    await toggleRepost(sharer, postId);
    expect(await whoShared(postId)).toEqual([sharer]);
    await expect(editPost(author, postId, { body: "Barriers went up across the footbridge at ten past nine.", correction: true, note: "" })).rejects.toThrow(/what you corrected/);
    await editPost(author, postId, { headline: "Footbridge closed at Alder Quay", body: "Barriers went up across the footbridge at ten past nine.", correction: true, note: "It was ten past nine, not nine." });
    const revision = await db.postRevision.findFirstOrThrow({ where: { postId } });
    expect(revision).toMatchObject({ correction: true, note: "It was ten past nine, not nine." });
    expect(await told(sharer, "CORRECTION", postId)).toBe(1);
    expect(await told(stranger, "CORRECTION", postId)).toBe(0);
    expect(await told(author, "CORRECTION", postId)).toBe(0);
    // (the list every phone compares with what it watched: the same for everyone, saying who was told already)
    const since = new Date(Date.now() - 60_000);
    const forStranger = (await recentChanges(since, stranger)).find((change) => change.postId === postId);
    expect(forStranger).toMatchObject({ kind: "corrected", note: "It was ten past nine, not nine.", toldYou: false });
    expect((await recentChanges(since, sharer)).find((change) => change.postId === postId)?.toldYou).toBe(true);
    expect((await recentChanges(since, author)).find((change) => change.postId === postId)?.toldYou).toBe(true);
  });

  it("list posts now disputed or rated false, for phones that watched them", async () => {
    const author = await person("listed");
    const checker = await person("checker", { verifierAs: "REVIEWER" });
    const postId = await report(author);
    const since = new Date(Date.now() - 60_000);
    await decide(checker, postId, "FALSE", "The photo was taken in another city in 2019.");
    expect((await recentChanges(since)).find((change) => change.postId === postId)).toMatchObject({ kind: "false", toldYou: false });
  });

  it("are told by a phone only for posts it watched before they changed, once", () => {
    const at = "2026-10-29T12:00:00.000Z";
    const changes = [
      { postId: "watched-before", kind: "corrected" as const, note: "The time was wrong.", title: "One", at },
      { postId: "watched-after", kind: "false" as const, note: null, title: "Two", at },
      { postId: "never-watched", kind: "disputed" as const, note: null, title: "Three", at },
      { postId: "told-already", kind: "disputed" as const, note: null, title: "Four", at, toldYou: true },
    ];
    const watched = { "watched-before": Date.parse(at) - 1000, "watched-after": Date.parse(at) + 1000, "told-already": Date.parse(at) - 1000 };
    expect(changesToTell(changes, watched, new Set()).map((change) => change.postId)).toEqual(["watched-before"]);
    expect(changesToTell(changes, watched, new Set([`watched-before corrected ${at}`]))).toEqual([]);
    expect(changeWords(changes[0])).toBe("was corrected: The time was wrong.");
    expect(changeWords(changes[1])).toBe("was rated false");
    expect(changeWords(changes[2])).toBe("has been disputed");
  });

  it("keep a phone's watched posts for 60 days, at most a thousand", () => {
    const now = Date.parse("2026-10-29T12:00:00.000Z");
    expect(Object.keys(keptWatched({ fresh: now - DAY, old: now - (WATCHED_DAYS + 1) * DAY }, now))).toEqual(["fresh"]);
    const many = Object.fromEntries(Array.from({ length: WATCHED_MOST + 5 }, (_, at) => [`post-${at}`, now - at]));
    const kept = keptWatched(many, now);
    expect(Object.keys(kept)).toHaveLength(WATCHED_MOST);
    expect(kept["post-0"]).toBe(now);
    expect(kept[`post-${WATCHED_MOST + 4}`]).toBeUndefined();
  });
});

describe("before sharing", () => {
  it("asks for a post that is not confirmed, and not for one that is, or an opinion nobody disputes", () => {
    expect(shareWarning("UNVERIFIED")).toBe("This hasn't been confirmed yet. Share anyway?");
    expect(shareWarning("DISPUTED", "OPINION", "Repost")).toBe("This has been disputed. Repost anyway?");
    expect(shareWarning("FALSE")).toBe("This has been rated false. Share anyway?");
    expect(shareWarning("VERIFIED")).toBeNull();
    expect(shareWarning("UNVERIFIED", "OPINION")).toBeNull();
    expect(shareWarning(null)).toBeNull();
  });
});
