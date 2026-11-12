// A post on a news website (lib/site/embed.ts; the owner, 5 November 2026): any site may frame its card, which runs
// nothing and shows the post's label as it is now, who reported it (nobody in particular for an anonymous post), and a
// link back; a post taken down, or a reply, is not shown. The oEmbed answer gives the same frame from a post's link,
// and only for a post of this site. Against a real (temporary) database. The people and places are fictional.
import { describe, expect, it, vi } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const embed = await import("@/app/embed/[id]/route");
const oembed = await import("@/app/api/oembed/route");

vi.stubEnv("AUTH_URL", "https://prosophic.com");

let made = 0;
const person = async (name: string) =>
  (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, displayName: `${name[0].toUpperCase()}${name.slice(1)}` }, select: { id: true } })).id;
const report = async (author: string, headline: string, body: string) => (await createPost(author, { type: "LOCAL_ISSUE", headline, body, place: "Kelso Street" })).id;
const card = (id: string, theme = "") => embed.GET(new Request(`https://prosophic.com/embed/${id}${theme}`), { params: Promise.resolve({ id }) } as never);
const asked = (query: string) => oembed.GET(new Request(`https://prosophic.com/api/oembed?${query}`));

describe("a post's card for another website", () => {
  it("may be framed anywhere, runs nothing, and says the post's label, who reported it and where it is", async () => {
    const ana = await person("ana");
    const id = await report(ana, "Bridge closed <again>", "The Mill Road bridge is closed to cars & bikes until spring.");
    const answer = await card(id);
    expect(answer.status).toBe(200);
    const policy = answer.headers.get("Content-Security-Policy")!;
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("frame-ancestors *");
    expect(policy).not.toContain("script-src");
    expect(answer.headers.get("X-Frame-Options")).toBeNull();
    const page = await answer.text();
    expect(page).not.toMatch(/<script/i);
    expect(page).toContain("Unverified");
    expect(page).toContain("Not confirmed yet.");
    expect(page).toContain("Bridge closed &lt;again&gt;");
    expect(page).toContain("cars &amp; bikes");
    expect(page).toContain("Reported by Ana");
    expect(page).toContain(`href="https://prosophic.com/post/${id}"`);
  });

  it("follows the post's label, and names nobody for an anonymous post", async () => {
    const ben = await person("ben");
    const id = await report(ben, "Water main burst", "Water is coming up through the road by the school.");
    await db.post.update({ where: { id }, data: { status: "VERIFIED", anonymous: true } });
    const page = await (await card(id, "?theme=dark")).text();
    expect(page).toContain("Verified");
    expect(page).toContain("Every claim in it is backed by independent sources");
    expect(page).toContain("Reported by Anonymous source");
    expect(page).not.toContain("Ben");
    expect(page).toContain("color-scheme: dark");
  });

  it("is not there for a post taken down, nor for a reply", async () => {
    const cara = await person("cara");
    const gone = await report(cara, "Fire on Elm Street", "Smoke from the corner shop.");
    await db.post.update({ where: { id: gone }, data: { removedAt: new Date(), removalReason: "HIDDEN" } });
    const reply = await report(cara, "Still smoking", "An hour later, still smoke.");
    await db.post.update({ where: { id: reply }, data: { parentId: gone } });
    for (const id of [gone, reply, "nothing-here"]) {
      const answer = await card(id);
      expect(answer.status, id).toBe(404);
      expect(await answer.text()).toContain("This post is not on WePeep now.");
    }
  });
});

describe("the oEmbed answer", () => {
  it("gives the frame for a link to a post of this site, narrower if asked", async () => {
    const dev = await person("dev");
    const id = await report(dev, "Road reopened", "The Mill Road bridge is open again.");
    const answer = await asked(`url=${encodeURIComponent(`https://prosophic.com/post/${id}`)}&maxwidth=400`);
    expect(answer.status).toBe(200);
    const said = (await answer.json()) as Record<string, unknown>;
    expect(said).toMatchObject({ version: "1.0", type: "rich", provider_name: "WePeep", title: "Road reopened", author_name: "Dev", width: 400 });
    expect(said.html).toContain(`<iframe src="https://prosophic.com/embed/${id}" width="400"`);
  });

  it("gives nothing for another site's link, a post taken down, or another format", async () => {
    const eve = await person("eve");
    const id = await report(eve, "Power cut", "The lights are out on Kelso Street.");
    expect((await asked(`url=${encodeURIComponent(`https://elsewhere.example/post/${id}`)}`)).status).toBe(404);
    expect((await asked(`url=${encodeURIComponent(`https://prosophic.com/u/eve`)}`)).status).toBe(404);
    expect((await asked(`url=${encodeURIComponent(`https://prosophic.com/post/${id}`)}&format=xml`)).status).toBe(501);
    await db.post.update({ where: { id }, data: { removedAt: new Date(), removalReason: "HIDDEN" } });
    expect((await asked(`url=${encodeURIComponent(`https://prosophic.com/post/${id}`)}`)).status).toBe(404);
  });
});
