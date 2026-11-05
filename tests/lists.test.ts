// Lists, which are also starter packs (lib/social/lists.ts; the owner's list, 5 November 2026): a private list is its
// owner's alone; a public one anyone may see and follow everyone on at once, never someone blocked either way, nor
// oneself; its posts are its people's, never an anonymous one; only its owner changes it. Against a real (temporary)
// database. The people and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { LISTS_MAX, ListError, addToList, createList, deleteList, followAll, listFor, listPosts, listsOf, removeFromList, updateList } = await import("@/lib/social/lists");

let made = 0;
const person = async (name: string) => {
  made += 1;
  const username = `${name}_${made}`;
  const { id } = await db.user.create({ data: { email: `${name}-${made}@example.test`, username, displayName: name }, select: { id: true } });
  return { id, username };
};
const report = async (author: string, headline: string) => (await createPost(author, { type: "LOCAL_ISSUE", headline, body: `${headline}, on Kelso Street.`, place: "Kelso Street" })).id;

describe("a list", () => {
  it("is its owner's alone until it is public, and then anyone's to see", async () => {
    const owner = await person("lena");
    const other = await person("max");
    const id = await createList(owner.id, { name: "  Kelso   reporters ", about: "Who reports from Kelso." });
    expect((await listFor(id, owner.id))?.name).toBe("Kelso reporters");
    expect(await listFor(id, other.id)).toBeNull();
    expect(await listFor(id, null)).toBeNull();
    expect(await listsOf(owner.id, other.id)).toEqual([]);
    await updateList(owner.id, id, { name: "Kelso reporters", public: true });
    expect((await listFor(id, null))?.public).toBe(true);
    expect((await listsOf(owner.id, other.id)).map((list) => list.id)).toEqual([id]);
    await expect(updateList(other.id, id, { name: "Mine now", public: true })).rejects.toThrow(ListError);
    await expect(createList(owner.id, { name: " " })).rejects.toThrow("Give the list a name.");
  });

  it("holds people by username, never someone blocked either way, and only its owner changes who", async () => {
    const owner = await person("nia");
    const ana = await person("ana");
    const blocker = await person("bo");
    const id = await createList(owner.id, { name: "Neighbours", public: true });
    await addToList(owner.id, id, `@${ana.username.toUpperCase()}`);
    await addToList(owner.id, id, ana.username);
    await db.block.create({ data: { blockerId: blocker.id, blockedId: owner.id } });
    await expect(addToList(owner.id, id, blocker.username)).rejects.toThrow("You cannot put them on a list.");
    await expect(addToList(owner.id, id, "nobody_by_that_name")).rejects.toThrow("There is nobody with that username.");
    await expect(addToList(ana.id, id, owner.username)).rejects.toThrow("That list is not yours.");
    expect((await listFor(id, null))?.members.map((member) => member.id)).toEqual([ana.id]);
    await removeFromList(ana.id, id, ana.id);   // (not hers to change)
    expect((await listFor(id, null))?.members).toHaveLength(1);
    await removeFromList(owner.id, id, ana.id);
    expect((await listFor(id, null))?.members).toHaveLength(0);
  });

  it("shows its people's posts, never an anonymous one or a reply, nor anyone else's", async () => {
    const owner = await person("omar");
    const on = await person("pia");
    const off = await person("quin");
    const id = await createList(owner.id, { name: "Pia" });
    await addToList(owner.id, id, on.username);
    const shown = await report(on.id, "Bridge closed");
    const anonymous = await report(on.id, "Something seen");
    await db.post.update({ where: { id: anonymous }, data: { anonymous: true } });
    await createPost(on.id, { type: "DEBATE", body: "Still closed.", parentId: shown });
    await report(off.id, "Bins not collected");
    expect((await listPosts(id, owner.id)).posts.map((post) => post.id)).toEqual([shown]);
  });

  it("is a starter pack: everyone on it followed at once, but not oneself, nor anyone blocked, nor twice", async () => {
    const owner = await person("rae");
    const [a, b, c] = [await person("sam"), await person("tam"), await person("uma")];
    const id = await createList(owner.id, { name: "Starter", public: true });
    for (const one of [a, b, c, owner]) await addToList(owner.id, id, one.username);
    const reader = await person("vic");
    await db.block.create({ data: { blockerId: c.id, blockedId: reader.id } });
    expect(await followAll(reader.id, id)).toEqual({ added: 3, left: false });   // (a, b and the owner; not c, who blocked them)
    expect(await db.follow.count({ where: { followerId: reader.id } })).toBe(3);
    expect(await followAll(reader.id, id)).toEqual({ added: 0, left: false });
    expect((await followAll(owner.id, id)).added).toBe(3);   // (its owner, everyone but themselves)
    const secret = await createList(owner.id, { name: "Private" });
    await expect(followAll(reader.id, secret)).rejects.toThrow(ListError);
  });

  it("is deleted only by its owner, and only so many are kept", async () => {
    const owner = await person("wes");
    const other = await person("xia");
    const id = await createList(owner.id, { name: "One" });
    await deleteList(other.id, id);
    expect(await listFor(id, owner.id)).not.toBeNull();
    await deleteList(owner.id, id);
    expect(await listFor(id, owner.id)).toBeNull();
    for (let n = 0; n < LISTS_MAX; n += 1) await createList(owner.id, { name: `List ${n}` });
    await expect(createList(owner.id, { name: "One too many" })).rejects.toThrow(`You can keep ${LISTS_MAX} lists`);
  });
});
