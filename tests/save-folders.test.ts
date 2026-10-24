// Folders for saved posts, against a real (temporary) database. What must hold: a folder is made by putting a saved post
// in it, and the same name in other capitals is the same folder; it is listed with how many it holds while it holds
// something; a post goes out of a folder, or the folder goes, and what was in it stays saved; a post not saved cannot
// be put in one; twenty at most; Saved shows one folder at a time. The people and posts are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { FOLDERS_MAX, SaveError, foldersOf, removeFolder, savedPosts, setSaveFolder, toggleSave } = await import("@/lib/posts/saves");
const { resetLimits } = await import("@/lib/moderation/limits");

let reader = "";
const posts: string[] = [];
beforeAll(async () => {
  resetLimits();
  reader = (await db.user.create({ data: { email: "reader@example.test", username: "keen_reader" }, select: { id: true } })).id;
  const writer = (await db.user.create({ data: { email: "writer@example.test", username: "harbour_writer" }, select: { id: true } })).id;
  for (let count = 0; count < 4; count += 1) {
    const post = (await db.post.create({ data: { authorId: writer, type: "REPORT", headline: `Report ${count}`, body: `What happened, number ${count}.` }, select: { id: true } })).id;
    posts.push(post);
    await toggleSave(reader, post);
  }
});

describe("folders of saved posts", () => {
  it("are made by being used, one name whatever its capitals, listed with how many each holds", async () => {
    expect(await setSaveFolder(reader, posts[0], "  Flood   coverage ")).toBe("Flood coverage");
    expect(await setSaveFolder(reader, posts[1], "flood COVERAGE")).toBe("Flood coverage");
    expect(await setSaveFolder(reader, posts[2], "Council")).toBe("Council");
    expect(await foldersOf(reader)).toEqual([{ name: "Council", count: 1 }, { name: "Flood coverage", count: 2 }]);
    const shown = await savedPosts(reader, 0, "Flood coverage");
    expect(shown.posts.map((post) => post.id).sort()).toEqual([posts[0], posts[1]].sort());
    expect(shown.folderOf[posts[0]]).toBe("Flood coverage");
    expect((await savedPosts(reader)).posts).toHaveLength(4);
  });

  it("let a post out, or go, and what was in them stays saved", async () => {
    expect(await setSaveFolder(reader, posts[2], null)).toBeNull();
    expect((await foldersOf(reader)).map((folder) => folder.name)).toEqual(["Flood coverage"]);   // (empty: gone)
    expect(await removeFolder(reader, "Flood coverage")).toBe(2);
    expect(await foldersOf(reader)).toEqual([]);
    expect((await savedPosts(reader)).posts).toHaveLength(4);
  });

  it("keep one name whatever its capitals, also while all a folder holds is taken down", async () => {
    await setSaveFolder(reader, posts[2], "Council");
    await db.post.update({ where: { id: posts[2] }, data: { removedAt: new Date() } });
    expect(await foldersOf(reader)).toEqual([]);   // (nothing in it can be seen)
    expect(await setSaveFolder(reader, posts[1], "COUNCIL")).toBe("Council");
    await db.post.update({ where: { id: posts[2] }, data: { removedAt: null } });
    expect(await foldersOf(reader)).toEqual([{ name: "Council", count: 2 }]);
    expect(await removeFolder(reader, "Council")).toBe(2);
  });

  it("hold only posts that are saved, twenty folders at most, and an unsaved post leaves its folder", async () => {
    await toggleSave(reader, posts[3]);   // (taken out of what was saved)
    await expect(setSaveFolder(reader, posts[3], "Somewhere")).rejects.toBeInstanceOf(SaveError);
    const writer = (await db.user.findUniqueOrThrow({ where: { username: "harbour_writer" }, select: { id: true } })).id;
    for (let count = 0; count < FOLDERS_MAX; count += 1) {
      const post = (await db.post.create({ data: { authorId: writer, type: "REPORT", headline: `Kept ${count}`, body: `Kept for folder ${count}.` }, select: { id: true } })).id;
      await toggleSave(reader, post);
      await setSaveFolder(reader, post, `Folder ${count}`);
    }
    await expect(setSaveFolder(reader, posts[0], "One too many")).rejects.toThrow(/20 folders/);
    expect(await setSaveFolder(reader, posts[0], "folder 3")).toBe("Folder 3");   // (an old one is still fine)
    await toggleSave(reader, posts[3]);   // (saved again: in no folder)
    expect((await savedPosts(reader)).folderOf[posts[3]]).toBeNull();
  });
});
