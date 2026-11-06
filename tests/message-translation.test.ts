// Translating a private message (lib/posts/translation.ts translateMessage; the owner, 6 November 2026): only for someone
// in the conversation, only that message's words go to the AI, and nothing is kept. Against a real (temporary) database;
// the AI is a stand-in. The people are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { sendMessage } = await import("@/lib/messages");
const { toggleFollow } = await import("@/lib/posts/votes");
const { translateMessage, TranslationError } = await import("@/lib/posts/translation");

let made = 0;
const person = async (name: string) => (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true } })).id;

describe("translating a message", () => {
  it("is for the people in the conversation, sends the AI that message's words alone, and says when it needs none", async () => {
    const [one, two, outsider] = await Promise.all([person("one"), person("two"), person("outsider")]);
    await toggleFollow(one, { userId: two });
    await toggleFollow(two, { userId: one });
    const { messageId } = await sendMessage(one, { toUserId: two, body: "¿Dónde está el puente?" });
    const asked: string[] = [];
    const ai = (answer: object) => ({
      name: "test",
      model: "test",
      complete: async ({ user }: { system: string; user: string }) => {
        asked.push(user);
        return JSON.stringify(answer);
      },
    });
    expect(await translateMessage(messageId, two, "en-GB", ai({ from: "es", text: "Where is the bridge?" }))).toEqual({ from: "es", to: "en", text: "Where is the bridge?" });
    expect(asked).toEqual(["¿Dónde está el puente?"]);
    await expect(translateMessage(messageId, outsider, "en", ai({ from: "es", text: "Where is the bridge?" }))).rejects.toBeInstanceOf(TranslationError);
    expect(asked).toHaveLength(1);   // (nothing was sent for someone outside it)
    expect(await translateMessage(messageId, one, "es", ai({ from: "es", text: "¿Dónde está el puente?" }))).toEqual({ same: true, to: "es" });
  });
});
