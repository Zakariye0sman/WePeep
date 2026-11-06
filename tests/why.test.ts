// "Why am I seeing this post?" (lib/posts/why.ts): which of its feed's reasons a post meets, never more than the post
// itself shows. Against a real (temporary) database. The people are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { whyShown } = await import("@/lib/posts/why");

let made = 0;
const person = async (name: string) =>
  db.user.create({ data: { createdAt: new Date(Date.now() - 7 * 86_400_000), email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}` }, select: { id: true, username: true } });

describe("why a post is in a feed", () => {
  it("says whom and what the reader follows of it, then the feed's own rule; never who posted as an anonymous source", async () => {
    const reader = await person("reader"), writer = await person("writer");
    await db.follow.create({ data: { followerId: reader.id, userId: writer.id } });
    await db.follow.create({ data: { followerId: reader.id, tag: "ferry" } });
    const open = await createPost(writer.id, { type: "REPORT", headline: "Ferry late", body: "The #ferry was an hour late this morning." });
    const masked = await createPost(writer.id, { type: "REPORT", headline: "Ferry crew", body: "The #ferry crew walked out at noon.", anonymous: true });
    expect(await whyShown(open.id, reader.id, "following")).toEqual([`You follow @${writer.username}.`, "You follow #ferry.", expect.stringContaining("Following is everything")]);
    expect(await whyShown(masked.id, reader.id, "following")).toEqual(["You follow #ferry.", expect.stringContaining("Following is everything")]);
    expect(await whyShown(open.id, writer.id, "breaking")).toEqual(["It is your own post.", expect.stringContaining("Breaking is every new report")]);
    expect(await whyShown("no-such-post", reader.id, "breaking")).toEqual([]);
  });
});
