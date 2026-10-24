// Pinned and archived conversations, against a real (temporary) database. What must hold: a pinned conversation is first
// in the inbox, the latest pinned at the top, three at most (a fourth unpins the one pinned longest ago); an archived one
// is out of the inbox, under Archived, until something new is said in it, and is not counted on the badge meanwhile;
// archiving unpins, pinning brings back; only a conversation in one's own inbox; a search looks through the archived
// too. The people are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { MessageError, acceptRequest, archivedCount, conversationsFor, sendMessage, setArchived, setPinned, thread, unreadCount } = await import("@/lib/messages");
const { resetLimits } = await import("@/lib/moderation/limits");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;
const names = ["ana", "ben", "cara", "dev", "eli"] as const;
let me = "";
const them: Record<string, string> = {};
const talk: Record<string, string> = {};
const inbox = async () => (await conversationsFor(me)).map((one) => names.find((name) => talk[name] === one.id));

beforeAll(async () => {
  resetLimits();
  me = await person("keeper");
  for (const name of names) {
    them[name] = await person(name);
    talk[name] = (await sendMessage(me, { toUserId: them[name], body: `Hello ${name}, about the bridge works (${made}).` })).conversationId;
    await new Promise((resolve) => setTimeout(resolve, 5));   // (each said a moment after the one before)
  }
});

describe("pinned conversations", () => {
  it("are first, the latest pinned at the top, three at most", async () => {
    expect(await inbox()).toEqual(["eli", "dev", "cara", "ben", "ana"]);
    await setPinned(me, talk.ana, true);
    expect(await inbox()).toEqual(["ana", "eli", "dev", "cara", "ben"]);
    await setPinned(me, talk.ben, true);
    await setPinned(me, talk.cara, true);
    expect(await inbox()).toEqual(["cara", "ben", "ana", "eli", "dev"]);
    await setPinned(me, talk.dev, true);   // (a fourth: the one pinned longest ago, ana, is unpinned)
    expect(await inbox()).toEqual(["dev", "cara", "ben", "eli", "ana"]);
    expect((await conversationsFor(me)).filter((one) => one.pinned)).toHaveLength(3);
    expect((await thread(me, talk.dev))?.pinned).toBe(true);
    await setPinned(me, talk.dev, false);
    expect((await thread(me, talk.dev))?.pinned).toBe(false);
  });

  it("are only one's own, in one's inbox", async () => {
    await expect(setPinned(them.eli, talk.eli, true)).rejects.toBeInstanceOf(MessageError);   // (a request eli has not accepted)
    await expect(setPinned(them.ana, talk.ben, true)).rejects.toBeInstanceOf(MessageError);   // (not ana's conversation)
    await expect(setArchived(them.ana, talk.ben, true)).rejects.toBeInstanceOf(MessageError);
  });
});

describe("archived conversations", () => {
  it("are out of the inbox until something new is said, unpinned, and looked through by a search", async () => {
    await setArchived(me, talk.cara, true);
    expect(await inbox()).not.toContain("cara");
    expect((await conversationsFor(me, { box: "archived" })).map((one) => one.id)).toEqual([talk.cara]);
    expect(await archivedCount(me)).toBe(1);
    expect((await thread(me, talk.cara))?.archived).toBe(true);
    expect((await conversationsFor(me, { query: "bridge works" })).map((one) => one.id)).toContain(talk.cara);
    await acceptRequest(them.cara, talk.cara);
    await sendMessage(them.cara, { conversationId: talk.cara, body: "The works start on Monday." });
    expect((await inbox())[0]).toBe("ben");   // (ben is still pinned)
    expect(await inbox()).toContain("cara");
    expect(await archivedCount(me)).toBe(0);
    await setPinned(me, talk.cara, true);
    await setArchived(me, talk.cara, true);
    expect((await conversationsFor(me, { box: "archived" }))[0]).toMatchObject({ id: talk.cara, pinned: false, archived: true });
  });

  it("are not counted on the badge while put away, and pinning brings one back", async () => {
    await acceptRequest(them.eli, talk.eli);
    const before = await unreadCount(me);
    await sendMessage(them.eli, { conversationId: talk.eli, body: "Are you going to the meeting?" });
    expect(await unreadCount(me)).toBe(before + 1);
    await setArchived(me, talk.eli, true);
    expect(await unreadCount(me)).toBe(before);   // (put away: not counted, and not marked as read)
    await setPinned(me, talk.eli, true);
    expect(await inbox()).toContain("eli");
    expect((await conversationsFor(me)).find((one) => one.id === talk.eli)?.archived).toBe(false);   // (asked without opening it: opening reads it)
    expect(await unreadCount(me)).toBe(before + 1);
  });
});
