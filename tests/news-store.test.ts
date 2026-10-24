// What the News page keeps in the database: that headlines, scores and the day's count survive a restart, and that a
// second process notices when they change.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { databaseNewsStore: store } = await import("@/lib/news/store");
const { NewsService } = await import("@/lib/news/service");

const article = (title: string, site: string) => ({ title, description: "", url: `https://${site}/${encodeURIComponent(title)}`, publishedAt: "2026-04-02T10:00:00Z", sourceName: site, sourceUrl: `https://${site}` });

describe("the News page's store", () => {
  it("starts empty, and gives back what was saved", async () => {
    const empty = await store.load();
    expect(empty).toEqual({ version: "", sources: {}, scores: {}, requests: { day: "", count: 0 }, asked: {} });

    const first = await store.saveSource("gnews:world", { fetchedAt: "2026-04-02T12:00:00.000Z", articles: [article("Port strike", "www.reuters.com")] });
    const second = await store.saveScores({ abc: { score: 41, reasons: ["Names its sources."], basis: "0:0", scoredAt: "2026-04-02T12:05:00.000Z" } }, []);
    await store.saveRequests({ day: "2026-04-02", count: 3 });
    await store.saveAsked({ world: "2026-04-02T12:00:00.000Z" });
    expect(first).not.toBe(second);   // every change to the headlines or the scores moves the version on
    expect(await store.version()).toBe(second);

    const held = await store.load();
    expect(held.version).toBe(second);
    expect(held.sources["gnews:world"]).toEqual({ fetchedAt: "2026-04-02T12:00:00.000Z", articles: [article("Port strike", "www.reuters.com")] });
    expect(held.scores).toEqual({ abc: { score: 41, reasons: ["Names its sources."], basis: "0:0", scoredAt: "2026-04-02T12:05:00.000Z" } });
    expect([held.requests, held.asked]).toEqual([{ day: "2026-04-02", count: 3 }, { world: "2026-04-02T12:00:00.000Z" }]);

    await store.saveScores({}, ["abc"]);
    expect((await store.load()).scores).toEqual({});
  });

  it("leaves out a row that is not what was saved, rather than guessing at it", async () => {
    await db.newsSource.create({ data: { key: "damaged", fetchedAt: new Date(), articles: "not a list" } });
    await db.newsSource.create({ data: { key: "partly", fetchedAt: new Date(), articles: [{ title: "Kept", url: "https://example.invalid/a" }, { nothing: true }, null] } });
    const held = await store.load();
    expect(held.sources.damaged).toBeUndefined();
    expect(held.sources.partly.articles).toEqual([{ title: "Kept", url: "https://example.invalid/a", description: "", publishedAt: "" }]);
  });

  it("lets a restarted server draw the page without asking anyone again", async () => {
    let calls = 0;
    const make = () =>
      new NewsService({
        store,
        fetchCategory: async () => {
          calls += 1;
          return [article("Trial results", "www.wsj.com")];
        },
        gnewsConfigured: () => true,
        fetchFeed: async () => [],
        feedsEnabled: () => false,
        askAi: async () => "",
        aiConfigured: () => false,
        now: () => new Date(),
        pause: async () => undefined,
      });
    const titles = async (service: InstanceType<typeof NewsService>) => (await service.page("health")).columns.center.map((shown) => shown.title);
    expect(await titles(make())).toEqual(["Trial results"]);
    expect(await titles(make())).toEqual(["Trial results"]);
    expect(calls).toBe(1);
  });
});
