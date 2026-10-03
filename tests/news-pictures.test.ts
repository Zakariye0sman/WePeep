// The pictures that come with news stories: found in what the newsrooms publish, fetched by this server and never by
// the reader's browser, and shown as small copies. Nothing here reaches the internet: the "publisher" is a server
// started by the test on this machine, and the pictures are made by the test.
import http from "node:http";
import type { AddressInfo } from "node:net";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { NotFetchable, fetchPublicFile, type FetchPolicy } from "@/lib/factcheck/retrieve";
import { parseFeed } from "@/lib/news/feeds";
import { readGnews } from "@/lib/news/gnews";
import { NewsPictures, THUMBNAIL_WIDTH } from "@/lib/news/images";
import { NewsService, articleId } from "@/lib/news/service";
import type { Held, NewsStore } from "@/lib/news/store";
import type { Article } from "@/lib/news/types";

const item = (inside: string) => `<rss><channel><item><title>Bridge reopens</title><link>https://example.invalid/a</link>${inside}</item></channel></rss>`;
const pictureIn = (inside: string) => parseFeed(item(inside))[0].image;

describe("the picture a newsroom gives with a story", () => {
  it("is found however the feed gives it", () => {
    expect(pictureIn(`<media:content url="https://img.example.invalid/a.jpg" medium="image" width="1200"/>`)).toBe("https://img.example.invalid/a.jpg");
    expect(pictureIn(`<media:content url="https://img.example.invalid/b" type="image/webp"></media:content>`)).toBe("https://img.example.invalid/b");
    expect(pictureIn(`<media:group><media:content url="https://img.example.invalid/c.png"/></media:group>`)).toBe("https://img.example.invalid/c.png");
    // several sizes: the smallest that is wide enough, else the widest
    expect(pictureIn(`<media:content url="https://img.example.invalid/huge.jpg" medium="image" width="7000"/><media:content url="https://img.example.invalid/fit.jpg" medium="image" width="800"/><media:content url="https://img.example.invalid/tiny.jpg" medium="image" width="150"/>`)).toBe("https://img.example.invalid/fit.jpg");
    expect(pictureIn(`<media:content url="https://img.example.invalid/150.jpg" medium="image" width="150"/><media:content url="https://img.example.invalid/300.jpg" medium="image" width="300"/>`)).toBe("https://img.example.invalid/300.jpg");
    expect(pictureIn(`<media:thumbnail url="https://img.example.invalid/d.jpg?w=240&amp;h=160"/>`)).toBe("https://img.example.invalid/d.jpg?w=240&h=160");
    expect(pictureIn(`<enclosure url="https://img.example.invalid/e.jpg" type="image/jpeg" length="1234"/>`)).toBe("https://img.example.invalid/e.jpg");
    expect(pictureIn(`<description><![CDATA[<p><img alt="x" src="https://img.example.invalid/f.jpg"> After two years.</p>]]></description>`)).toBe("https://img.example.invalid/f.jpg");
  });

  it("is left out when there is none, or when what is given is not a picture or not a web address", () => {
    expect(parseFeed(item("<description>No picture here.</description>"))[0]).not.toHaveProperty("image");
    expect(pictureIn(`<media:content url="https://media.example.invalid/clip.mp4" medium="video"/>`)).toBeUndefined();
    expect(pictureIn(`<enclosure url="https://media.example.invalid/audio.mp3" type="audio/mpeg"/>`)).toBeUndefined();
    expect(pictureIn(`<media:thumbnail url="javascript:alert(1)"/>`)).toBeUndefined();
    expect(pictureIn(`<media:thumbnail url="/relative/picture.jpg"/>`)).toBeUndefined();
  });

  it("comes with GNews's stories too", () => {
    const [withPicture, without, bad] = readGnews({ articles: [
      { title: "A", url: "https://example.invalid/a", image: "https://img.example.invalid/a.jpg" },
      { title: "B", url: "https://example.invalid/b" },
      { title: "C", url: "https://example.invalid/c", image: "data:image/png;base64,AAAA" },
    ] });
    expect(withPicture.image).toBe("https://img.example.invalid/a.jpg");
    expect(without).not.toHaveProperty("image");
    expect(bad).not.toHaveProperty("image");
  });
});

describe("the News page", () => {
  it("says which stories have a picture, and gives a picture's address only for a story it holds", async () => {
    const held: Held = { version: "1", sources: {}, scores: {}, requests: { day: "", count: 0 }, asked: {} };
    const store: NewsStore = {
      version: async () => held.version,
      load: async () => JSON.parse(JSON.stringify(held)) as Held,
      saveSource: async (key, entry) => {
        held.sources[key] = entry;
        return (held.version = String(Number(held.version) + 1));
      },
      saveScores: async () => held.version,
      saveRequests: async () => undefined,
      saveAsked: async () => undefined,
    };
    const stories: Article[] = [
      { title: "With a picture", description: "", url: "https://www.reuters.com/a", publishedAt: "2026-04-02T10:00:00Z", sourceName: "Reuters", sourceUrl: "https://www.reuters.com", image: "https://img.example.invalid/a.jpg" },
      { title: "Without one", description: "", url: "https://www.reuters.com/b", publishedAt: "2026-04-02T09:00:00Z", sourceName: "Reuters", sourceUrl: "https://www.reuters.com" },
    ];
    const service = new NewsService({
      store,
      fetchCategory: async () => stories,
      gnewsConfigured: () => true,
      fetchFeed: async () => [],
      feedsEnabled: () => false,
      askAi: async () => "",
      aiConfigured: () => false,
      now: () => new Date("2026-04-02T12:00:00Z"),
      pause: async () => undefined,
    });
    const page = await service.page("science");
    expect(page.columns.center.map((article) => [article.title, article.picture])).toEqual([["With a picture", true], ["Without one", false]]);
    expect((await service.headlines()).headlines).toEqual([]);   // (Home shows the top stories; this topic is another)
    expect(await service.pictureOf(articleId("https://www.reuters.com/a"))).toBe("https://img.example.invalid/a.jpg");
    expect(await service.pictureOf(articleId("https://www.reuters.com/b"))).toBeNull();
    expect(await service.pictureOf(articleId("https://somewhere-else.example.invalid/x"))).toBeNull();   // not a story it holds
  });
});

describe("the small copy", () => {
  const big = () => sharp({ create: { width: 1600, height: 900, channels: 3, background: "#3a6" } }).jpeg().toBuffer();

  it("is made once, smaller, as WebP, and kept", async () => {
    let fetched = 0;
    const pictures = new NewsPictures(async () => {
      fetched += 1;
      return { contentType: "image/jpeg", body: await big() };
    });
    const [first, second] = await Promise.all([pictures.small("https://img.example.invalid/a.jpg"), pictures.small("https://img.example.invalid/a.jpg")]);
    const again = await pictures.small("https://img.example.invalid/a.jpg");
    expect(fetched).toBe(1);   // asked for three times, fetched once
    expect(first).toBe(second);
    expect(again).toBe(first);
    const made = await sharp(first!).metadata();
    expect([made.format, made.width]).toEqual(["webp", THUMBNAIL_WIDTH]);
    expect(first!.length).toBeLessThan((await big()).length);
  });

  it("is nothing when the address does not give a picture, and that is not asked again for a while", async () => {
    let now = 1_000_000;
    let fetched = 0;
    const answers: Record<string, () => Promise<{ contentType: string; body: Buffer }>> = {
      "https://example.invalid/page": async () => ({ contentType: "text/html", body: Buffer.from("<html>not a picture</html>") }),
      "https://example.invalid/broken.jpg": async () => ({ contentType: "image/jpeg", body: Buffer.from("these are not the bytes of a picture") }),
      "https://example.invalid/gone.jpg": async () => {
        throw new NotFetchable("answered 404");
      },
    };
    const pictures = new NewsPictures(async (url) => {
      fetched += 1;
      return answers[url]();
    }, () => now);
    for (const url of Object.keys(answers)) expect(await pictures.small(url)).toBeNull();
    expect(fetched).toBe(3);
    await pictures.small("https://example.invalid/gone.jpg");
    expect(fetched).toBe(3);                 // not straight away
    now += 16 * 60 * 1000;
    await pictures.small("https://example.invalid/gone.jpg");
    expect(fetched).toBe(4);                 // but again later, in case it has appeared
  });
});

describe("fetching a picture from a publisher", () => {
  let server: http.Server;
  let base: string;
  const local: FetchPolicy = { address: (address) => address === "127.0.0.1", anyPort: true };
  let picture: Buffer;

  beforeAll(async () => {
    picture = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#963" } }).png().toBuffer();
    server = http.createServer((request, response) => {
      if (request.url === "/picture.png") return void response.writeHead(200, { "Content-Type": "image/png" }).end(picture);
      if (request.url === "/moved") return void response.writeHead(302, { Location: "/picture.png" }).end();
      if (request.url === "/to-private") return void response.writeHead(302, { Location: "http://169.254.169.254/latest/meta-data/" }).end();
      if (request.url === "/huge") return void response.writeHead(200, { "Content-Type": "image/png" }).end(Buffer.alloc(200_000, 1));
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const want = { maxBytes: 100_000, accept: "image/*", whole: true };

  it("gets the whole file, following a redirect to another public address", async () => {
    const direct = await fetchPublicFile(`${base}/picture.png`, { ...want, policy: local });
    expect([direct.contentType, direct.body.equals(picture)]).toEqual(["image/png", true]);
    expect((await fetchPublicFile(`${base}/moved`, { ...want, policy: local })).body.equals(picture)).toBe(true);
  });

  it("refuses a private address, a redirect to one, something missing, and something too large to be whole", async () => {
    await expect(fetchPublicFile(`${base}/picture.png`, want)).rejects.toBeInstanceOf(NotFetchable);            // this machine, under the public-only rule
    await expect(fetchPublicFile(`${base}/to-private`, { ...want, policy: local })).rejects.toThrow(/not a public web page/);
    await expect(fetchPublicFile(`${base}/missing`, { ...want, policy: local })).rejects.toThrow(/404/);
    await expect(fetchPublicFile(`${base}/huge`, { ...want, policy: local })).rejects.toThrow(/too large/);
    await expect(fetchPublicFile("file:///c:/windows/win.ini", want)).rejects.toBeInstanceOf(NotFetchable);
  });
});
