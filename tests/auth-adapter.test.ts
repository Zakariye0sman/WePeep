// Ending a sign-in session. A browser can still hold the cookie of a session the server has already ended (a
// sign-out whose answer never arrived); asking again for it to be ended must not be an error, or that person can no
// longer sign in. Against a real (temporary) database. The person is fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { authAdapter } = await import("@/lib/accounts/auth-adapter");

describe("ending a session", () => {
  it("ends the one named, leaves the others, and does nothing (without failing) when it is already gone", async () => {
    const adapter = authAdapter();
    const user = await db.user.create({ data: { email: "returning@example.test", username: "returning_reader" }, select: { id: true } });
    const expires = new Date(Date.now() + 86_400_000);
    await db.session.createMany({ data: [{ sessionToken: "phone", userId: user.id, expires }, { sessionToken: "laptop", userId: user.id, expires }] });

    await adapter.deleteSession!("phone");
    expect((await db.session.findMany({ select: { sessionToken: true } })).map((session) => session.sessionToken)).toEqual(["laptop"]);

    // the cookie is still in the browser, the session is not in the database
    await expect(adapter.deleteSession!("phone")).resolves.toBeUndefined();
    await expect(adapter.deleteSession!("never-existed")).resolves.toBeUndefined();
    expect(await db.session.count()).toBe(1);

    // (the rest of the adapter is Prisma's own: a session that exists is still found with its person)
    expect((await adapter.getSessionAndUser!("laptop"))?.user.id).toBe(user.id);
    expect(await adapter.getSessionAndUser!("phone")).toBeNull();
  });
});
