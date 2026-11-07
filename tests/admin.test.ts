// The admin portal (admin/): it answers only at this computer's own address and only with its key, takes forms only
// from its own pages, shows what people wrote without ever running it, never shows a private message nobody reported,
// and decides through the site's own moderation, so its decisions are recorded and told like the site's. Also the two
// ways of moderating it added to the site's code: taking a post down that nobody flagged, and putting one back up.
// Against a real (temporary) database. People and posts are fictional.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-admin-"));
process.env.ADMIN_LIVE_URL = "http://127.0.0.1:9";   // (nothing answers there: the overview's check of the live site fails fast)
delete process.env.AUTH_URL;
delete process.env.ADMIN_USERNAME;
const { db } = await import("@/lib/db");
const { getStorage } = await import("@/lib/storage");
const { FlagError, takeDown, restorePost } = await import("@/lib/moderation");
const { cookieFrom, formToken, hostAllowed, loadKey, originAllowed, same, sessionToken } = await import("../admin/security");
const { html, Html } = await import("../admin/html");
const { createPortal } = await import("../admin/server");

let counter = 0;
const person = (role: "USER" | "MODERATOR" | "ADMIN" = "USER") => {
  counter += 1;
  return db.user.create({ data: { email: `person${counter}@example.test`, username: `person${counter}`, role }, select: { id: true, username: true, role: true } });
};
const postBy = (authorId: string, headline = "Bridge closed on Main Street", body = "The bridge was closed this morning after a crack was found.") =>
  db.post.create({ data: { type: "REPORT", authorId, headline, body }, select: { id: true } });
const told = (userId: string) => db.notification.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { kind: true, detail: true } });

describe("the portal's locks", () => {
  it("answers only at this computer's own address, and takes forms only from its own pages", () => {
    expect(hostAllowed("127.0.0.1:3300", 3300)).toBe(true);
    expect(hostAllowed("localhost:3300", 3300)).toBe(true);
    // (a page elsewhere that points a name of its own at this computer)
    expect(hostAllowed("evil.example:3300", 3300)).toBe(false);
    expect(hostAllowed("127.0.0.1:3200", 3300)).toBe(false);
    expect(hostAllowed(undefined, 3300)).toBe(false);
    expect(originAllowed("http://127.0.0.1:3300", 3300)).toBe(true);
    expect(originAllowed("https://prosophic.com", 3300)).toBe(false);
    expect(originAllowed("http://evil.example", 3300)).toBe(false);
    expect(originAllowed(undefined, 3300)).toBe(true);   // (a program that is not a browser: it still needs the cookie and the token)
  });

  it("opens with a key made once and kept, and compares secrets whole", () => {
    const folder = mkdtempSync(path.join(tmpdir(), "prosophic-admin-key-"));
    try {
      const file = path.join(folder, ".admin-key");
      const key = loadKey(file);
      expect(key.length).toBeGreaterThanOrEqual(32);
      expect(loadKey(file)).toBe(key);   // the same on the next start: a link kept in the browser still works
      expect(readFileSync(file, "utf8").trim()).toBe(key);
      expect(sessionToken(key)).not.toBe(formToken(key));
      expect(sessionToken(key)).not.toContain(key);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
    expect(same("abc", "abc")).toBe(true);
    expect(same("abd", "abc")).toBe(false);
    expect(same("ab", "abc")).toBe(false);
    expect(same(null, "abc")).toBe(false);
    expect(cookieFrom("a=1; prosophic_admin=xyz=; b=2", "prosophic_admin")).toBe("xyz=");
    expect(cookieFrom(undefined, "prosophic_admin")).toBeNull();
  });

  it("shows what people wrote, and never runs it", () => {
    const written = `<script>alert("hi")</script><img src=x onerror=alert(1)>`;
    const shown = html`<p title="${written}">${written}</p>`.text;
    expect(shown).not.toContain("<script>");
    expect(shown).not.toContain("<img");
    expect(shown).toContain("&lt;script&gt;");
    expect(shown).toContain("&quot;hi&quot;");
    // (only what the portal itself made goes in as it is)
    expect(html`<div>${new Html("<b>bold</b>")}</div>`.text).toBe("<div><b>bold</b></div>");
    expect(html`<p>${null}${undefined}${false}${["a", "<b>"]}</p>`.text).toBe("<p>a&lt;b&gt;</p>");
  });
});

describe("taking a post down that nobody flagged, and putting it back up", () => {
  it("is for moderators, for the four reasons only, with a reason; it goes on the record and the author is told", async () => {
    const [mod, author, flagger, member] = await Promise.all([person("MODERATOR"), person(), person(), person()]);
    const post = await postBy(author.id);
    const open = await db.flag.create({ data: { kind: "SPAM", reason: "This is the same advert, posted again.", postId: post.id, raisedById: flagger.id }, select: { id: true } });

    await expect(takeDown(member, { postId: post.id, kind: "SPAM", resolution: "An advert for a market stall." })).rejects.toThrow(FlagError);
    await expect(takeDown(mod, { postId: post.id, kind: "VIEWPOINT", resolution: "I do not agree with it at all." })).rejects.toThrow(FlagError);
    await expect(takeDown(mod, { postId: post.id, kind: "SPAM", resolution: "Spam." })).rejects.toThrow(/sentence or two/);

    await takeDown(mod, { postId: post.id, kind: "SPAM", resolution: "An advert for a market stall, posted over and over." });
    const after = await db.post.findUniqueOrThrow({ where: { id: post.id }, select: { removedAt: true, removalReason: true, removalNote: true, removedById: true } });
    expect(after.removedAt).not.toBeNull();
    expect([after.removalReason, after.removalNote, after.removedById]).toEqual(["SPAM", "An advert for a market stall, posted over and over.", mod.id]);
    // on the record: a flag raised and upheld by the moderator; the open one decided with it
    const record = await db.flag.findMany({ where: { postId: post.id }, orderBy: { createdAt: "asc" }, select: { id: true, status: true, raisedById: true, resolvedById: true } });
    expect(record).toHaveLength(2);
    expect(record.every((flag) => flag.status === "UPHELD" && flag.resolvedById === mod.id)).toBe(true);
    expect(record.find((flag) => flag.id !== open.id)?.raisedById).toBe(mod.id);
    expect(await told(author.id)).toEqual([{ kind: "POST_REMOVED", detail: "An advert for a market stall, posted over and over." }]);
    expect(await told(flagger.id)).toEqual([{ kind: "FLAG_DECIDED", detail: "Upheld: An advert for a market stall, posted over and over." }]);
    await expect(takeDown(mod, { postId: post.id, kind: "SPAM", resolution: "An advert for a market stall, again." })).rejects.toThrow(/no longer there/);

    // put back up: the decisions marked reversed, the author told, the post shown again
    await expect(restorePost(member, { postId: post.id, resolution: "It was a real report after all." })).rejects.toThrow(FlagError);
    await restorePost(mod, { postId: post.id, resolution: "It was a real report about the stall's opening, not an advert." });
    const back = await db.post.findUniqueOrThrow({ where: { id: post.id }, select: { removedAt: true, removalReason: true, removalNote: true, removedById: true } });
    expect(back).toEqual({ removedAt: null, removalReason: null, removalNote: null, removedById: null });
    const reversed = await db.flag.findMany({ where: { postId: post.id }, select: { status: true, resolution: true } });
    expect(reversed.every((flag) => flag.status === "REJECTED" && /\(Reversed on \d{4}-\d{2}-\d{2}: It was a real report/.test(flag.resolution ?? ""))).toBe(true);
    expect((await told(author.id)).map((notice) => notice.kind)).toEqual(["POST_REMOVED", "POST_RESTORED"]);
  });

  it("never puts back a post its author deleted", async () => {
    const [mod, author] = await Promise.all([person("MODERATOR"), person()]);
    const post = await postBy(author.id);
    await db.post.update({ where: { id: post.id }, data: { removedAt: new Date(), removedById: author.id } });
    await expect(restorePost(mod, { postId: post.id, resolution: "Putting it back as a favour." })).rejects.toThrow(/not taken down by a moderator/);
  });
});

describe("the portal itself", () => {
  const key = "k".repeat(48);
  let port = 0;
  let server: ReturnType<typeof createPortal>;
  let admin: { id: string; username: string | null; role: string };
  let cookie = "";

  /** A request to the portal as a browser (or another program) would make it, with full control of its headers. */
  function call(method: string, address: string, options: { host?: string; cookie?: string; origin?: string; form?: Record<string, string> } = {}) {
    const body = options.form ? new URLSearchParams(options.form).toString() : undefined;
    return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; text: string }>((resolve, reject) => {
      const outgoing = httpRequest(
        {
          host: "127.0.0.1",
          port,
          method,
          path: address,
          headers: {
            Host: options.host ?? `127.0.0.1:${port}`,
            ...(options.cookie ? { Cookie: options.cookie } : {}),
            ...(options.origin ? { Origin: options.origin } : {}),
            ...(body !== undefined ? { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(body) } : {}),
          },
        },
        (incoming) => {
          const chunks: Buffer[] = [];
          incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
          incoming.on("end", () => resolve({ status: incoming.statusCode ?? 0, headers: incoming.headers, text: Buffer.concat(chunks).toString("utf8") }));
        },
      );
      outgoing.on("error", reject);
      outgoing.end(body);
    });
  }
  const page = (address: string) => call("GET", address, { cookie });
  /** What the page a form led to says went wrong (or null). */
  const error = (location: unknown) => new URL(String(location), "http://portal").searchParams.get("error");
  const send = (address: string, form: Record<string, string>, origin = `http://127.0.0.1:${port}`) => call("POST", address, { cookie, origin, form: { token: formToken(key), ...form } });

  beforeAll(async () => {
    admin = await person("ADMIN");
    // a free port, then the portal on it (it checks the address it is asked at against its own port)
    const probe = createPortal({ port: 0, key }).listen(0, "127.0.0.1");
    await new Promise((resolve) => probe.once("listening", resolve));
    port = (probe.address() as AddressInfo).port;
    await new Promise((resolve) => probe.close(resolve));
    server = createPortal({ port, key });
    await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", () => resolve()));
  });
  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("shows nothing without its key, nothing at another address, and turns the key into a cookie that leaves the address", async () => {
    const locked = await call("GET", "/");
    expect(locked.status).toBe(403);
    expect(locked.text).toContain("Open the portal with the link shown in its window");
    expect(locked.text).not.toContain("Overview");
    expect((await call("GET", "/?key=wrong")).status).toBe(403);
    expect((await call("GET", `/?key=${key}`, { host: "evil.example" })).status).toBe(421);

    const opened = await call("GET", `/flags?key=${key}`);
    expect(opened.status).toBe(303);
    expect(opened.headers.location).toBe("/flags");
    const set = String(opened.headers["set-cookie"]);
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Strict/);
    cookie = set.split(";")[0];

    const overview = await page("/");
    expect(overview.status).toBe(200);
    expect(overview.text).toContain("<h1>Overview</h1>");
    expect(overview.text).toContain(`acting as @${admin.username}`);
    expect(String(overview.headers["content-security-policy"])).toContain("default-src 'none'");
    expect(String(overview.headers["content-security-policy"])).not.toContain("script-src");
    expect(overview.headers["x-frame-options"]).toBe("DENY");
  });

  it("shows what people wrote as text, never as part of the page", async () => {
    const author = await person();
    const post = await postBy(author.id, `<script>alert("posted")</script>`, `Hello <img src=x onerror=alert(1)>`);
    for (const address of ["/posts", `/posts/${post.id}`]) {
      const shown = await page(address);
      expect(shown.status, address).toBe(200);
      expect(shown.text, address).toContain("&lt;script&gt;alert(&quot;posted&quot;)&lt;/script&gt;");
      expect(shown.text, address).not.toContain(`<script>alert("posted")</script>`);
      expect(shown.text, address).not.toContain("<img src=x");
    }
  });

  it("finds posts and people whatever the capitals", async () => {
    const author = await db.user.create({ data: { email: "Night.Owl@Example.test", username: "night_owl", displayName: "Night Owl" }, select: { id: true } });
    await postBy(author.id, "Flooding on Harbour Road", "Water is over the kerb outside the ferry terminal.");
    for (const words of ["harbour", "FERRY"]) expect((await page(`/posts?q=${words}`)).text, words).toContain("Flooding on Harbour Road");
    for (const words of ["night owl", "night.owl@example"]) expect((await page(`/people?q=${encodeURIComponent(words)}`)).text, words).toContain("Night.Owl@Example.test");
  });

  it("takes a form only from its own pages, with its token, and decides through the site's moderation", async () => {
    const [author, flagger] = await Promise.all([person(), person()]);
    const post = await postBy(author.id);
    const flag = await db.flag.create({ data: { kind: "DOXXING", reason: "It gives a neighbour's home address.", postId: post.id, raisedById: flagger.id }, select: { id: true } });
    const decision = { decision: "uphold", resolution: "It publishes a private home address." };

    // from another site's page, or without the token, or without the cookie: refused, and nothing changes
    expect((await send(`/flags/${flag.id}/decide`, decision, "http://evil.example")).status).toBe(403);
    expect((await call("POST", `/flags/${flag.id}/decide`, { cookie, origin: `http://127.0.0.1:${port}`, form: decision })).status).toBe(403);
    expect((await call("POST", `/flags/${flag.id}/decide`, { origin: `http://127.0.0.1:${port}`, form: { token: formToken(key), ...decision } })).status).toBe(403);
    expect((await db.flag.findUniqueOrThrow({ where: { id: flag.id } })).status).toBe("OPEN");

    // too short a reason: said at the top of the page, and nothing changes
    const short = await send(`/flags/${flag.id}/decide`, { decision: "uphold", resolution: "No." });
    expect(short.status).toBe(303);
    expect(error(short.headers.location)).toMatch(/^Say why/);
    expect((await page(String(short.headers.location))).text).toContain("flash-error");

    const done = await send(`/flags/${flag.id}/decide`, decision);
    expect(done.status).toBe(303);
    expect(String(done.headers.location)).toMatch(/^\/flags\?done=/);
    const decided = await db.flag.findUniqueOrThrow({ where: { id: flag.id }, select: { status: true, resolvedById: true, resolution: true } });
    expect(decided).toEqual({ status: "UPHELD", resolvedById: admin.id, resolution: "It publishes a private home address." });
    expect((await db.post.findUniqueOrThrow({ where: { id: post.id } })).removalReason).toBe("DOXXING");
    expect((await told(author.id)).map((notice) => notice.kind)).toEqual(["POST_REMOVED"]);

    // and back up from the post's page
    const restored = await send(`/posts/${post.id}/restore`, { resolution: "The address was the author's own shop, given on purpose." });
    expect(restored.status).toBe(303);
    expect((await db.post.findUniqueOrThrow({ where: { id: post.id } })).removedAt).toBeNull();
  });

  it("never shows a private message, or its photo, unless someone in the conversation reported it", async () => {
    const [sender, other] = await Promise.all([person(), person()]);
    const storageKey = `test/${Date.now()}.png`;
    await getStorage().put(storageKey, Buffer.from("not really a picture"), "image/png");
    const media = await db.mediaAsset.create({ data: { uploaderId: sender.id, kind: "IMAGE", status: "READY", storageKey, mimeType: "image/png", bytes: 20, sha256: "0".repeat(64) }, select: { id: true } });
    const conversation = await db.conversation.create({ data: { startedById: sender.id, members: { create: [{ userId: sender.id }, { userId: other.id }] } }, select: { id: true } });
    const message = await db.message.create({ data: { conversationId: conversation.id, senderId: sender.id, body: "A private word, not for anyone else.", mediaId: media.id }, select: { id: true } });

    expect((await page(`/media/${media.id}`)).status).toBe(404);
    for (const address of ["/", "/flags", "/flags?show=decided", `/people/${sender.id}`]) expect((await page(address)).text, address).not.toContain("A private word");

    await db.flag.create({ data: { kind: "CREDIBLE_THREAT", reason: "This message threatens me.", messageId: message.id, raisedById: other.id } });
    const flags = await page("/flags");
    expect(flags.text).toContain("A private word, not for anyone else.");
    expect(flags.text).toContain("Only this message is shown");
    const picture = await page(`/media/${media.id}`);
    expect([picture.status, picture.headers["content-type"]]).toEqual([200, "image/png"]);
  });

  it("keeps an administrator, asks for the username before deleting an account, and handles feedback", async () => {
    // the only administrator cannot be made something else
    const demote = await send(`/people/${admin.id}/role`, { role: "USER" });
    expect(error(demote.headers.location)).toMatch(/only administrator/);
    expect((await db.user.findUniqueOrThrow({ where: { id: admin.id } })).role).toBe("ADMIN");
    // nor deleted by the portal that acts as it
    expect(error((await send(`/people/${admin.id}/delete`, { confirm: admin.username ?? "" })).headers.location)).toMatch(/cannot delete it/);

    const member = await person();
    await send(`/people/${member.id}/role`, { role: "MODERATOR" });
    expect((await db.user.findUniqueOrThrow({ where: { id: member.id } })).role).toBe("MODERATOR");

    const wrong = await send(`/people/${member.id}/delete`, { confirm: "someone-else" });
    expect(error(wrong.headers.location)).toBe(`Type ${member.username} to confirm.`);
    expect(await db.user.count({ where: { id: member.id } })).toBe(1);
    const gone = await send(`/people/${member.id}/delete`, { confirm: member.username ?? "" });
    expect(String(gone.headers.location)).toMatch(/^\/people\?done=/);
    expect(await db.user.count({ where: { id: member.id } })).toBe(0);

    const feedback = await db.feedback.create({ data: { kind: "PROBLEM", message: "The map does not load on my phone." }, select: { id: true } });
    expect((await page("/feedback")).text).toContain("The map does not load on my phone.");
    await send(`/feedback/${feedback.id}`, { what: "done", show: "new" });
    expect((await db.feedback.findUniqueOrThrow({ where: { id: feedback.id } })).status).toBe("DONE");
    expect((await page("/feedback?show=done")).text).toContain("The map does not load on my phone.");
  });

  it("writes down requests from authorities, only to be counted, and says them in public only when cleared", async () => {
    const { requestCounts, requestsPublished } = await import("@/lib/site/authority-requests");
    expect((await page("/requests")).text).toContain("None so far.");
    const refused = await send("/requests", { receivedOn: "2999-01-01", source: "COURT", kind: "DATA" });
    expect(error(refused.headers.location)).toBe("Give the day it arrived.");
    expect(error((await send("/requests", { receivedOn: "2026-10-01", source: "NOBODY", kind: "DATA" })).headers.location)).toBe("Choose who sent it.");
    await send("/requests", { receivedOn: "2026-10-01", source: "COURT", kind: "REMOVAL" });
    await send("/requests", { receivedOn: "2026-10-02", source: "LAW_ENFORCEMENT", kind: "DATA" });
    const [first] = await db.authorityRequest.findMany({ orderBy: { receivedAt: "asc" }, select: { id: true, outcome: true } });
    expect(first.outcome).toBe("OPEN");
    await send(`/requests/${first.id}`, { outcome: "REFUSED" });
    expect((await db.authorityRequest.findUniqueOrThrow({ where: { id: first.id } })).outcome).toBe("REFUSED");
    expect(error((await send(`/requests/${first.id}`, { outcome: "WHATEVER" })).headers.location)).toBe("Choose how it ended.");
    const counts = await requestCounts(null);
    expect(counts.all).toBe(2);
    expect(counts.sources.find((one) => one.source === "COURT")?.count).toBe(1);
    expect(counts.outcomes.find((one) => one.outcome === "REFUSED")?.count).toBe(1);
    // the record holds nothing but the day, who, what and how it ended
    expect(Object.keys(await db.authorityRequest.findFirstOrThrow()).sort()).toEqual(["createdAt", "id", "kind", "outcome", "receivedAt", "source"]);
    // private until cleared
    delete process.env.PUBLISH_AUTHORITY_REQUESTS;
    expect(requestsPublished()).toBe(false);
    process.env.PUBLISH_AUTHORITY_REQUESTS = "yes";
    expect(requestsPublished()).toBe(true);
    delete process.env.PUBLISH_AUTHORITY_REQUESTS;
  });
});
