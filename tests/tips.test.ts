// The tip line to newsrooms (lib/accounts/tips.ts; the owner's list, 5 November 2026): only a news outlet takes tips; a
// tip keeps nothing about who sent it, only what they wrote and, if they chose, a way to reach them; the outlet and its
// editors are told one came, never what it says; it is deleted after TIP_DAYS. Against a real (temporary) database. The
// outlets and people are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { TIP_DAYS, TipError, deleteTip, forgetOldTips, markTipsRead, sendTip, tipsFor } = await import("@/lib/accounts/tips");
const { notificationHref, notificationSentence } = await import("@/lib/notifications");

let made = 0;
const account = async (name: string, reporterType: "OUTLET" | "JOURNALIST" | null = null) => {
  made += 1;
  const username = `${name}_${made}`;
  const { id } = await db.user.create({ data: { email: `${name}-${made}@example.test`, username, reporterType }, select: { id: true } });
  return { id, username };
};
const TIP = "The council is closing the Mill Road library next month; the letter went out today.";

describe("a tip", () => {
  it("goes only to a news outlet, and must say something", async () => {
    const reporter = await account("writer", "JOURNALIST");
    const outlet = await account("gazette", "OUTLET");
    await expect(sendTip(reporter.username, { body: TIP })).rejects.toThrow("That account does not take tips.");
    await expect(sendTip("nobody_here", { body: TIP })).rejects.toThrow(TipError);
    await expect(sendTip(outlet.username, { body: "Too short" })).rejects.toThrow("Say a little more");
    await expect(sendTip(outlet.username, { body: "x".repeat(4001) })).rejects.toThrow("Keep it to");
  });

  it("keeps what was written and nothing about who sent it, and tells the outlet and its editors only that one came", async () => {
    const outlet = await account("herald", "OUTLET");
    const editor = await account("editor");
    const reporter = await account("stringer");
    const invited = await account("invited");
    await db.teamMember.createMany({
      data: [
        { outletId: outlet.id, userId: editor.id, role: "EDITOR", acceptedAt: new Date() },
        { outletId: outlet.id, userId: reporter.id, role: "REPORTER", acceptedAt: new Date() },
        { outletId: outlet.id, userId: invited.id, role: "EDITOR" },
      ],
    });
    await sendTip(outlet.username.toUpperCase(), { body: `  ${TIP}  `, contact: " tips@example.test " });
    const [tip] = await db.tip.findMany({ where: { outletId: outlet.id } });
    expect(Object.keys(tip).sort()).toEqual(["body", "contact", "createdAt", "id", "outletId", "readAt"]);   // (no sender of any kind)
    expect(tip).toMatchObject({ body: TIP, contact: "tips@example.test", readAt: null });
    const told = await db.notification.findMany({ where: { kind: "TIP_RECEIVED" }, select: { userId: true, actorId: true, detail: true, postId: true } });
    expect(told.map((one) => one.userId).sort()).toEqual([outlet.id, editor.id].sort());
    for (const one of told) expect(one).toMatchObject({ actorId: null, postId: null, detail: outlet.username });
    expect(notificationSentence("TIP_RECEIVED", "Someone", outlet.username)).toBe(`A tip came for @${outlet.username}`);
    expect(notificationHref({ kind: "TIP_RECEIVED", claimId: null, detail: outlet.username, actor: null, post: null })).toBe(`/you/team/${outlet.username}#tips`);
  });

  it("is read on the outlet's own list, deleted only from it, and gone after its days", async () => {
    const outlet = await account("courier", "OUTLET");
    const other = await account("bugle", "OUTLET");
    await sendTip(outlet.username, { body: TIP });
    await sendTip(outlet.username, { body: `${TIP} A second letter came too.` });
    const [newest, older] = await tipsFor(outlet.id);
    await markTipsRead(outlet.id);
    expect((await tipsFor(outlet.id)).every((tip) => tip.readAt)).toBe(true);
    await deleteTip(other.id, newest.id);   // (not that outlet's)
    expect(await tipsFor(outlet.id)).toHaveLength(2);
    await deleteTip(outlet.id, newest.id);
    expect((await tipsFor(outlet.id)).map((tip) => tip.id)).toEqual([older.id]);
    await db.tip.update({ where: { id: older.id }, data: { createdAt: new Date(Date.now() - (TIP_DAYS + 1) * 86_400_000) } });
    expect(await forgetOldTips()).toBeGreaterThanOrEqual(1);
    expect(await tipsFor(outlet.id)).toHaveLength(0);
  });
});
