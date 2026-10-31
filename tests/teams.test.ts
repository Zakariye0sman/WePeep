// Team accounts for news outlets (docs/features/accounts-and-settings.md). This is the one place one person acts in
// another's name, so most of this is what must be refused. Through the real posting and editing code, against a real
// (temporary) database. People and outlets are fictional.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-team-storage-"));
const { db } = await import("@/lib/db");
const {
  answerTeamInvite,
  inviteToTeam,
  isEditorOf,
  mayEditFor,
  outletsToWriteFor,
  postForOutlet,
  publishSubmission,
  removeFromTeam,
  roleAt,
  sendBackSubmission,
  setTeamRole,
  teamPage,
  teamsOf,
  TeamError,
  TEAM_MAX,
  withdrawSubmission,
} = await import("@/lib/accounts/teams");
const { createPost } = await import("@/lib/posts/create");
const { describeFiles, editPost } = await import("@/lib/posts/manage");
const { saveUpload } = await import("@/lib/media/upload");
const { housekeeping } = await import("@/lib/site/housekeeping");
const { resetLimits } = await import("@/lib/moderation/limits");

let made = 0;
async function person(name = "ana", data: Record<string, unknown> = {}) {
  made += 1;
  const username = `${name}_${made}`;
  const { id } = await db.user.create({ data: { email: `${username}@example.test`, username, createdAt: new Date(Date.now() - 30 * 86_400_000), ...data } as never, select: { id: true } });
  return { id, username };
}
const outlet = () => person("gazette", { reporterType: "OUTLET" });
/** Someone who was asked, and said yes. */
async function joined(place: { id: string }, role: "EDITOR" | "REPORTER", name = role === "EDITOR" ? "editor" : "reporter") {
  const someone = await person(name);
  await inviteToTeam(place.id, someone.username, role);
  await answerTeamInvite(someone.id, place.id, true);
  return someone;
}
const words = () => {
  made += 1;
  return { type: "REPORT", headline: `The ferry stopped at Fenwick, ${made}`, body: `It stopped running at ${made} past four.`, place: "Fenwick" };
};
const clientId = () => `client-${made += 1}-abcdefgh`;
const told = (userId: string, kind: string) => db.notification.count({ where: { userId, kind: kind as never } });
async function photo() {
  made += 1;
  return sharp({ create: { width: 40, height: 30, channels: 3, background: { r: made % 256, g: 90, b: 40 } } }).jpeg().toBuffer();
}

beforeEach(() => resetLimits());

describe("joining a team", () => {
  it("is only for an outlet's account", async () => {
    const reader = await person("reader");
    const friend = await person("friend");
    await expect(inviteToTeam(reader.id, friend.username, "EDITOR")).rejects.toThrow(/news outlet/);
  });

  it("gives nothing until they say yes, and they are told", async () => {
    const gazette = await outlet();
    const asked = await person("asked");
    await inviteToTeam(gazette.id, `@${asked.username.toUpperCase()}`, "EDITOR");
    expect(await told(asked.id, "TEAM_INVITE")).toBe(1);
    expect(await roleAt(asked.id, gazette.id)).toBeNull();
    await expect(postForOutlet(asked.id, gazette.id, words())).rejects.toBeInstanceOf(TeamError);
    await answerTeamInvite(asked.id, gazette.id, true);
    expect(await roleAt(asked.id, gazette.id)).toBe("EDITOR");
    expect(await told(gazette.id, "TEAM_JOINED")).toBe(1);
  });

  it("can be turned down, and the outlet is not told", async () => {
    const gazette = await outlet();
    const asked = await person("asked");
    await inviteToTeam(gazette.id, asked.username, "REPORTER");
    await answerTeamInvite(asked.id, gazette.id, false);
    expect((await teamsOf(asked.id)).asking).toEqual([]);
    expect(await told(gazette.id, "TEAM_JOINED")).toBe(0);
  });

  it("refuses someone blocked, itself, nobody, a second invitation and too many", async () => {
    const gazette = await outlet();
    const blocked = await person("blocked");
    await db.block.create({ data: { blockerId: blocked.id, blockedId: gazette.id } });
    await expect(inviteToTeam(gazette.id, blocked.username, "EDITOR")).rejects.toBeInstanceOf(TeamError);
    await expect(inviteToTeam(gazette.id, gazette.username, "EDITOR")).rejects.toBeInstanceOf(TeamError);
    await expect(inviteToTeam(gazette.id, "nobody_here", "EDITOR")).rejects.toThrow(/nobody on Prosophic/);
    const once = await person("once");
    await inviteToTeam(gazette.id, once.username, "EDITOR");
    await expect(inviteToTeam(gazette.id, once.username, "EDITOR")).rejects.toThrow(/already/);
    const people = await Promise.all(Array.from({ length: TEAM_MAX - 1 }, () => person("member")));
    await db.teamMember.createMany({ data: people.map((one) => ({ outletId: gazette.id, userId: one.id, role: "REPORTER" as const })) });
    await expect(inviteToTeam(gazette.id, (await person("late")).username, "EDITOR")).rejects.toThrow(/can have/);
  });
});

describe("an editor", () => {
  it("publishes in the outlet's name, and the log says who", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const { id, url } = await postForOutlet(editor.id, gazette.id, words(), clientId());
    const post = await db.post.findUniqueOrThrow({ where: { id }, select: { authorId: true, anonymous: true } });
    expect(post).toEqual({ authorId: gazette.id, anonymous: false });
    expect(url).toBe(`/post/${id}`);
    expect(await db.teamLog.findFirst({ where: { outletId: gazette.id, postId: id }, select: { userId: true, action: true } })).toEqual({ userId: editor.id, action: "PUBLISHED" });
  });

  it("uses their own uploaded file for it, and nobody else's", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const mine = await saveUpload(editor.id, await photo());
    const { id } = await postForOutlet(editor.id, gazette.id, { ...words(), mediaIds: [mine.id] }, clientId());
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: mine.id } })).postId).toBe(id);
    const someone = await person("someone");
    const theirs = await saveUpload(someone.id, await photo());
    await expect(postForOutlet(editor.id, gazette.id, { ...words(), mediaIds: [theirs.id] }, clientId())).rejects.toThrow(/not available/);
  });

  it("edits the outlet's posts, with the log saying who, and the public history kept", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const { id } = await postForOutlet(editor.id, gazette.id, words(), clientId());
    await editPost(editor.id, id, { headline: "The ferry stopped at Fenwick, corrected", body: "It stopped running at five past four." });
    expect((await db.post.findUniqueOrThrow({ where: { id } })).headline).toBe("The ferry stopped at Fenwick, corrected");
    expect(await db.teamLog.count({ where: { outletId: gazette.id, postId: id, userId: editor.id, action: "EDITED" } })).toBe(1);
  });

  it("cannot edit anyone else's post", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const other = await person("other");
    const { id } = await createPost(other.id, words());
    await expect(editPost(editor.id, id, { headline: "Changed", body: "Changed." })).rejects.toThrow(/Only the person/);
    const otherOutlet = await outlet();
    const theirs = await createPost(otherOutlet.id, words());
    await expect(editPost(editor.id, theirs.id, { headline: "Changed", body: "Changed." })).rejects.toThrow(/Only the person/);
  });
});

describe("a reporter", () => {
  it("cannot publish: what they write waits at the desk, and editors are told", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const reporter = await joined(gazette, "REPORTER");
    const before = await db.post.count({ where: { authorId: gazette.id } });
    const { url } = await postForOutlet(reporter.id, gazette.id, words(), clientId());
    expect(url).toBe(`/you/team/${gazette.username}`);
    expect(await db.post.count({ where: { authorId: gazette.id } })).toBe(before);
    expect(await told(editor.id, "TEAM_SUBMITTED")).toBe(1);
    expect(await told(gazette.id, "TEAM_SUBMITTED")).toBe(1);
  });

  it("cannot edit the outlet's posts, or publish from the desk", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const reporter = await joined(gazette, "REPORTER");
    const { id } = await postForOutlet(editor.id, gazette.id, words(), clientId());
    await expect(editPost(reporter.id, id, { headline: "Changed", body: "Changed." })).rejects.toThrow(/Only the person/);
    const sent = await postForOutlet(reporter.id, gazette.id, words(), clientId());
    await expect(publishSubmission(reporter.id, sent.id)).rejects.toThrow(/Only an editor/);
  });

  it("goes up in the outlet's name when an editor publishes it, once, however often pressed", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const reporter = await joined(gazette, "REPORTER");
    const file = await saveUpload(reporter.id, await photo());
    const sent = await postForOutlet(reporter.id, gazette.id, { ...words(), mediaIds: [file.id] }, clientId());
    const postId = await publishSubmission(editor.id, sent.id);
    expect((await db.post.findUniqueOrThrow({ where: { id: postId } })).authorId).toBe(gazette.id);
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: file.id } })).postId).toBe(postId);
    expect(await told(reporter.id, "TEAM_DECIDED")).toBe(1);
    await expect(publishSubmission(editor.id, sent.id)).rejects.toThrow(/no longer at the desk/);
    expect(await db.teamLog.findFirst({ where: { postId }, select: { userId: true } })).toEqual({ userId: editor.id });
  });

  it("is told what it needs when it is sent back, and it needs saying", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const reporter = await joined(gazette, "REPORTER");
    const sent = await postForOutlet(reporter.id, gazette.id, words(), clientId());
    await expect(sendBackSubmission(editor.id, sent.id, "   ")).rejects.toThrow(/what it needs/);
    await sendBackSubmission(editor.id, sent.id, "Who told you this?");
    expect(await db.notification.findFirst({ where: { userId: reporter.id, kind: "TEAM_DECIDED" }, select: { detail: true } })).toEqual({ detail: "Who told you this?" });
    await expect(publishSubmission(editor.id, sent.id)).rejects.toThrow(/no longer at the desk/);
  });

  it("can take back what is still waiting, and nobody else's", async () => {
    const gazette = await outlet();
    const reporter = await joined(gazette, "REPORTER");
    const other = await joined(gazette, "REPORTER");
    const sent = await postForOutlet(reporter.id, gazette.id, words(), clientId());
    await withdrawSubmission(other.id, sent.id);
    expect(await db.teamSubmission.count({ where: { id: sent.id } })).toBe(1);
    await withdrawSubmission(reporter.id, sent.id);
    expect(await db.teamSubmission.count({ where: { id: sent.id } })).toBe(0);
  });

  it("cannot attach a file that is not theirs", async () => {
    const gazette = await outlet();
    const reporter = await joined(gazette, "REPORTER");
    const someone = await person("someone");
    const theirs = await saveUpload(someone.id, await photo());
    await expect(postForOutlet(reporter.id, gazette.id, { ...words(), mediaIds: [theirs.id] }, clientId())).rejects.toThrow(/not available/);
  });

  it("keeps a waiting report's files through the tidying up", async () => {
    const gazette = await outlet();
    const reporter = await joined(gazette, "REPORTER");
    const file = await saveUpload(reporter.id, await photo());
    const loose = await saveUpload(reporter.id, await photo());
    await postForOutlet(reporter.id, gazette.id, { ...words(), mediaIds: [file.id] }, clientId());
    await db.mediaAsset.updateMany({ where: { id: { in: [file.id, loose.id] } }, data: { createdAt: new Date(Date.now() - 30 * 86_400_000) } });
    await housekeeping();
    expect(await db.mediaAsset.count({ where: { id: file.id } })).toBe(1);
    expect(await db.mediaAsset.count({ where: { id: loose.id } })).toBe(0);
  });
});

describe("what ends, and when", () => {
  it("ends at once when someone is taken off, even with a post being written", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const { id } = await postForOutlet(editor.id, gazette.id, words(), clientId());
    await removeFromTeam(gazette.id, gazette.id, editor.id);
    await expect(postForOutlet(editor.id, gazette.id, words(), clientId())).rejects.toBeInstanceOf(TeamError);
    await expect(editPost(editor.id, id, { headline: "Changed", body: "Changed." })).rejects.toThrow(/Only the person/);
    expect(await teamPage(gazette.id, editor.id)).toBeNull();
  });

  it("follows a change of role at once", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    await setTeamRole(gazette.id, editor.id, "REPORTER");
    expect(await isEditorOf(editor.id, gazette.id)).toBe(false);
    const sent = await postForOutlet(editor.id, gazette.id, words(), clientId());
    expect(await db.teamSubmission.count({ where: { id: sent.id } })).toBe(1);
  });

  it("lets someone leave, and nobody else take them off", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const other = await joined(gazette, "EDITOR");
    await expect(removeFromTeam(other.id, gazette.id, editor.id)).rejects.toBeInstanceOf(TeamError);
    await removeFromTeam(editor.id, gazette.id, editor.id);
    expect(await roleAt(editor.id, gazette.id)).toBeNull();
  });

  it("keeps the log when a member's account goes, without them", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const { id } = await postForOutlet(editor.id, gazette.id, words(), clientId());
    await db.user.delete({ where: { id: editor.id } });
    expect(await db.teamLog.findFirst({ where: { postId: id }, select: { userId: true, action: true } })).toEqual({ userId: null, action: "PUBLISHED" });
    expect((await db.post.findUniqueOrThrow({ where: { id } })).authorId).toBe(gazette.id);
  });
});

describe("anonymous posts", () => {
  it("are never made for an outlet, however it is asked", async () => {
    const gazette = await outlet();
    await db.user.update({ where: { id: gazette.id }, data: { anonymousByDefault: true } });
    const editor = await joined(gazette, "EDITOR");
    const reporter = await joined(gazette, "REPORTER");
    await expect(postForOutlet(editor.id, gazette.id, { ...words(), anonymous: true }, clientId())).rejects.toThrow(/never anonymous/);
    await expect(postForOutlet(reporter.id, gazette.id, { ...words(), anonymous: true }, clientId())).rejects.toThrow(/never anonymous/);
    // (and the outlet's own choice of posting anonymously does not reach what its team posts)
    const { id } = await postForOutlet(editor.id, gazette.id, words(), clientId());
    expect((await db.post.findUniqueOrThrow({ where: { id } })).anonymous).toBe(false);
  });

  it("the outlet made itself are out of its team's reach, and out of its team's sight", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const hidden = await createPost(gazette.id, { ...words(), anonymous: true });
    const post = await db.post.findUniqueOrThrow({ where: { id: hidden.id }, select: { authorId: true, anonymous: true } });
    expect(await mayEditFor(editor.id, post)).toBe(false);
    await expect(editPost(editor.id, hidden.id, { headline: "Changed", body: "Changed." })).rejects.toThrow(/Only the person/);
    await expect(describeFiles(editor.id, hidden.id, {})).rejects.toThrow(/Only the person/);
    const shown = await postForOutlet(editor.id, gazette.id, words(), clientId());
    const page = await teamPage(gazette.id, editor.id);
    expect(page?.recent.map((one) => one.id)).toContain(shown.id);
    expect(page?.recent.map((one) => one.id)).not.toContain(hidden.id);
    expect(JSON.stringify(page)).not.toContain(hidden.id);
  });
});

describe("what each can see", () => {
  it("shows the desk and the log to editors and the outlet, and to nobody else", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const reporter = await joined(gazette, "REPORTER");
    await postForOutlet(editor.id, gazette.id, words(), clientId());
    await postForOutlet(reporter.id, gazette.id, words(), clientId());
    for (const id of [gazette.id, editor.id]) {
      const page = await teamPage(gazette.id, id);
      expect(page?.desk).toHaveLength(1);
      expect(page?.log.length).toBeGreaterThan(0);
    }
    const seen = await teamPage(gazette.id, reporter.id);
    expect(seen).toMatchObject({ desk: [], log: [], recent: [], editing: false, canRun: false });
    expect(seen?.mine).toHaveLength(1);
    expect(await teamPage(gazette.id, (await person("stranger")).id)).toBeNull();
  });

  it("offers the outlets someone can write for, and only those they joined", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const other = await outlet();
    await inviteToTeam(other.id, editor.username, "EDITOR");
    expect(await outletsToWriteFor(editor.id)).toEqual([{ id: gazette.id, name: gazette.username, role: "EDITOR" }]);
  });

  it("does not show readers who posted", async () => {
    const gazette = await outlet();
    const editor = await joined(gazette, "EDITOR");
    const { id } = await postForOutlet(editor.id, gazette.id, words(), clientId());
    const post = await db.post.findUniqueOrThrow({ where: { id } });
    expect(JSON.stringify(post)).not.toContain(editor.id);
  });
});
