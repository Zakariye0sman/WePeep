// Link cards. What must hold: a post is shown with the first link it gives, never one to this site, and a full stop is
// not part of a link; a page's card is what the page says of itself (its Open Graph tags, else its title), in plain
// words, its picture's address made whole; a page is read once and kept, one that could not be read is not asked for
// again for a day, and reading for one person or connection is limited. Pages here come from a server on this machine
// (no outside site is ever contacted by a test); a real (temporary) database.
import http from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { linkOf } = await import("@/lib/posts/link-rules");
const { cardFrom, cardOf, previewOf } = await import("@/lib/posts/link-previews");
const { allowed, LimitError, resetLimits } = await import("@/lib/moderation/limits");
type FetchPolicy = NonNullable<Parameters<typeof previewOf>[1]>["policy"];

describe("the link a post is shown with", () => {
  it("is the first it gives, without the sentence's full stop, and never one to this site", () => {
    expect(linkOf({ body: "The council's notice: https://council.example/notices/42." })).toBe("https://council.example/notices/42");
    expect(linkOf({ body: "See (https://news.example/a?b=1)!" })).toBe("https://news.example/a?b=1");
    expect(linkOf({ body: "Also https://second.example/", links: [{ url: "https://first.example/story" }] })).toBe("https://first.example/story");
    expect(linkOf({ body: "Our post https://prosophic.example/post/1 and https://other.example/x" }, "prosophic.example")).toBe("https://other.example/x");
    expect(linkOf({ body: "ftp://files.example/a and https://user:secret@site.example/" })).toBeNull();
    expect(linkOf({ body: "No link at all." })).toBeNull();
  });
});

describe("a page's card", () => {
  it("is what the page says of itself, in plain words, its picture's address made whole", () => {
    const page = `<html><head><title>Fallback title</title>
      <meta property="og:title" content="Flood barriers to be raised &amp; widened">
      <meta content='The council&#8217;s plan, in full.' property='og:description'>
      <meta name="og:site_name" content="Harbour Gazette">
      <meta property="og:image" content="/pictures/barrier.jpg"></head><body>…</body></html>`;
    expect(cardOf(page, "https://gazette.example/news/flood")).toEqual({ title: "Flood barriers to be raised & widened", description: "The council’s plan, in full.", siteName: "Harbour Gazette", image: "https://gazette.example/pictures/barrier.jpg" });
    expect(cardOf(`<title>Only a title &#x2019;here&#x2019;</title><meta name="twitter:image" content="javascript:alert(1)">`, "https://a.example/")).toEqual({ title: "Only a title ’here’", description: null, siteName: null, image: null });
    expect(cardOf(`<meta name="twitter:title" content="From Twitter's tags"><meta name="description" content="A line.">`, "https://a.example/")).toMatchObject({ title: "From Twitter's tags", description: "A line." });
    expect(cardOf(`<title>${"Long ".repeat(80)}</title>`, "https://a.example/").title).toMatch(/^Long .*…$/);
    expect(cardOf("<p>Nothing at all</p>", "https://a.example/").title).toBeNull();
  });
});

describe("reading a page", () => {
  let server: http.Server;
  let base = "";
  const asked = new Map<string, number>();
  const local: FetchPolicy = { address: (address) => address === "127.0.0.1", anyPort: true };
  beforeAll(async () => {
    server = http.createServer((request, response) => {
      asked.set(request.url ?? "", (asked.get(request.url ?? "") ?? 0) + 1);
      if (request.url === "/story") return response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<meta property="og:title" content="Bridge reopens"><meta property="og:image" content="${base}/picture.jpg">`);
      if (request.url === "/plain") return response.writeHead(200, { "content-type": "text/html" }).end("<p>No title here</p>");
      if (request.url === "/latin") return response.writeHead(200, { "content-type": "text/html; charset=iso-8859-1" }).end(Buffer.from("<title>Caf\xe9 reopens</title>", "latin1"));
      if (request.url === "/file") return response.writeHead(200, { "content-type": "application/pdf" }).end("%PDF");
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it("reads it once and keeps what it says, and reads it again after a week", async () => {
    const first = await previewOf(`${base}/story`, { policy: local });
    expect(first).toMatchObject({ title: "Bridge reopens", ok: true, imageUrl: `${base}/picture.jpg` });
    expect(cardFrom(first!)).toMatchObject({ url: `${base}/story`, host: `127.0.0.1:${new URL(base).port}`, title: "Bridge reopens", picture: `/api/links/${first!.id}/picture` });
    await previewOf(`${base}/story`, { policy: local });
    expect(asked.get("/story")).toBe(1);
    await previewOf(`${base}/story`, { policy: local, now: new Date(Date.now() + 8 * 86_400_000) });
    expect(asked.get("/story")).toBe(2);
    expect((await previewOf(`${base}/latin`, { policy: local }))?.title).toBe("Café reopens");
  });

  it("keeps a page that says nothing usable, or could not be read, as such for a day", async () => {
    for (const path of ["/plain", "/missing", "/file"]) {
      expect(await previewOf(`${base}${path}`, { policy: local }), path).toBeNull();
      expect(await previewOf(`${base}${path}`, { policy: local }), path).toBeNull();
      expect(asked.get(path), path).toBe(1);
      expect((await db.linkPreview.findUniqueOrThrow({ where: { url: `${base}${path}` } })).ok, path).toBe(false);
    }
    await previewOf(`${base}/plain`, { policy: local, now: new Date(Date.now() + 25 * 3_600_000) });
    expect(asked.get("/plain")).toBe(2);
    // and never a page on this machine without the tests' own permission
    expect(await previewOf(`${base}/story-elsewhere`)).toBeNull();
    expect(asked.get("/story-elsewhere")).toBeUndefined();
  });

  it("is limited for one person or connection, counting only the pages read", async () => {
    resetLimits();
    for (let count = 0; count < 120; count += 1) allowed("preview", "busy-reader");
    await expect(previewOf(`${base}/story-new`, { policy: local, who: "busy-reader" })).rejects.toBeInstanceOf(LimitError);
    expect(await previewOf(`${base}/story`, { policy: local, who: "busy-reader" })).not.toBeNull();   // (kept: not counted)
    resetLimits();
  });
});
