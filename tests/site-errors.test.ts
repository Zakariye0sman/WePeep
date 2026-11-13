// Knowing when the live site breaks (lib/site/errors.ts; the owner, 13 November 2026): each kind of error counted, its
// page kept without its query, administrators told of a new kind once an hour at most, and nothing of who it happened to.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { pagePath, recordServerError, TOLD_PER_DAY } = await import("@/lib/site/errors");

describe("the site's errors", () => {
  it("are counted by kind, without the query, and administrators are told of a new one once an hour at most", async () => {
    const admin = await db.user.create({ data: { email: "admin_errors@example.test", username: "admin_errors", role: "ADMIN" }, select: { id: true } });
    const member = await db.user.create({ data: { email: "member_errors@example.test", username: "member_errors" }, select: { id: true } });
    const at = new Date("2026-11-13T10:00:00Z");
    const broken = { message: "Cannot read properties of undefined (reading 'title')", path: "/search?q=my+private+search", method: "GET", kind: "render" };
    await recordServerError(broken, at);
    await recordServerError(broken, new Date(at.getTime() + 60_000));
    const [row] = await db.siteError.findMany({ where: { message: broken.message } });
    expect([row.count, row.path]).toEqual([2, "/search"]);
    const told = () => db.notification.count({ where: { userId: admin.id, kind: "SITE_ERROR" } });
    expect(await told()).toBe(1);
    expect(await db.notification.count({ where: { userId: member.id, kind: "SITE_ERROR" } })).toBe(0);
    // (an hour later, again; and a new kind at once)
    await recordServerError(broken, new Date(at.getTime() + 61 * 60_000));
    await recordServerError({ ...broken, message: "Another fault" }, new Date(at.getTime() + 62 * 60_000));
    expect(await told()).toBe(3);
    expect(TOLD_PER_DAY).toBeGreaterThan(0);
  });

  it("keep a page's path alone", () => {
    expect([pagePath("/post/abc?token=secret#x"), pagePath(""), pagePath("/discover")]).toEqual(["/post/abc", "/", "/discover"]);
  });
});
