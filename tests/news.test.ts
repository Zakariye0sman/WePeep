// The News page's logic, with stand-ins for GNews, the outlets' feeds, the AI and the clock: nothing here reaches the
// internet. The outlets are real names (the page sorts real outlets by their published lean); every headline is made up.
import { beforeEach, describe, expect, it } from "vitest";

import { ProviderBusy, ProviderRefused } from "@/lib/factcheck/providers";
import { StoryIndex, newsroomOf, wordsOf } from "@/lib/news/corroboration";
import { FeedError, OUTLETS, feedsEnabled, feedsFor, parseFeed } from "@/lib/news/feeds";
import { NewsApiError, readGnews } from "@/lib/news/gnews";
import { COLUMN_OF, COLUMNS, LEAN_BY_DOMAIN, LEAN_LABELS, domainOf, leanOf } from "@/lib/news/lean";
import { BLINDSPOT_WORDS, NOT_SCORED_YET, basis, blindspotOf, describe as describeReliability, forTheAi, isOpinion } from "@/lib/news/reliability";
import { SYSTEM, readReply, requestFor } from "@/lib/news/scoring";
import {
  AI_BATCH, AI_CALLS_PER_HOUR, AI_SECONDS_BETWEEN_CALLS, ARTICLES_PER_COLUMN, ARTICLES_PER_FEED, DAILY_REQUEST_BUDGET, FEED_REFRESH_SECONDS,
  KEEP_DAYS, MAX_HELD_PER_SOURCE, NewsService, REFRESH_SECONDS, SECONDS_BETWEEN_REQUESTS, SHOWING_EARLIER, TOPICS, UNAVAILABLE,
} from "@/lib/news/service";
import type { Held, NewsStore } from "@/lib/news/store";
import type { Article, NewsPage, ShownArticle } from "@/lib/news/types";

let made = 0;
/** A made-up headline from a site. */
function article(title: string, site: string, at = "2026-04-02T10:00:00Z", description = ""): Article {
  made += 1;
  return { title, description, url: `https://${site}/story/${made}`, publishedAt: at, sourceName: site, sourceUrl: `https://${site}` };
}

/** What a database would keep, in memory: so a "restarted" service can be given the same store. */
function memoryStore(): NewsStore & { held: Held } {
  let mark = 0;
  const held: Held = { version: "0", sources: {}, scores: {}, requests: { day: "", count: 0 }, asked: {} };
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  const bump = () => (held.version = String((mark += 1)));
  return {
    held,
    version: async () => held.version,
    load: async () => copy(held),
    saveSource: async (key, entry) => {
      held.sources[key] = copy(entry);
      return bump();
    },
    saveScores: async (scored, expired) => {
      Object.assign(held.scores, copy(scored));
      for (const id of expired) delete held.scores[id];
      return bump();
    },
    saveRequests: async (requests) => void (held.requests = copy(requests)),
    saveAsked: async (asked) => void (held.asked = copy(asked)),
  };
}

type World = ReturnType<typeof world>;
function world() {
  const state = {
    clock: new Date("2026-04-02T12:00:00Z"),
    calls: [] as string[],
    results: {} as Record<string, Article[] | Error>,
    configured: true,
    feedCalls: [] as string[],
    feedResults: {} as Record<string, Article[] | Error>,
    feedsOn: false,
    pauses: [] as number[],
    aiOn: true,
    aiRequests: [] as { id: string; outlet: string; headline: string; also_reported_by: { outlet: string; side: string }[] }[][],
    aiAnswer: null as null | string | Error,
    store: memoryStore(),
  };
  const newService = () =>
    new NewsService({
      store: state.store,
      fetchCategory: async (category) => {
        state.calls.push(category);
        const result = state.results[category] ?? [];
        if (result instanceof Error) throw result;
        return result;
      },
      gnewsConfigured: () => state.configured,
      fetchFeed: async (address) => {
        state.feedCalls.push(address);
        const result = state.feedResults[address] ?? [];
        if (result instanceof Error) throw result;
        return result;
      },
      feedsEnabled: () => state.feedsOn,
      askAi: async (system, message) => {
        expect(system).toBe(SYSTEM);
        const reports = JSON.parse(message.slice(message.indexOf("\n") + 1));
        state.aiRequests.push(reports);
        if (state.aiAnswer instanceof Error) throw state.aiAnswer;
        if (typeof state.aiAnswer === "string") return state.aiAnswer;
        // (a made-up judgement, only so each report's score can be told apart: more newsrooms, higher)
        return JSON.stringify({ scores: reports.map((r: { id: string; also_reported_by: unknown[] }) => ({ id: r.id, score: 30 + 20 * r.also_reported_by.length, reasons: [`Seen by ${r.also_reported_by.length} other newsrooms.`] })) });
      },
      aiConfigured: () => state.aiOn,
      now: () => state.clock,
      pause: async (milliseconds) => void state.pauses.push(milliseconds),
    });
  const later = (seconds: number) => (state.clock = new Date(state.clock.getTime() + seconds * 1000));
  return {
    state,
    newService,
    service: newService(),
    later,
    feedOf: (domain: string, topic: string) => feedsFor(topic).find((feed) => feed.domain === domain)!.address,
    /** The background scoring, round after round (each a little later, as it is paced) until nothing comes back. */
    async scoreAll(service: NewsService) {
      let total = 0;
      for (;;) {
        later(AI_SECONDS_BETWEEN_CALLS + 1);
        const got = await service.scoreDue();
        if (!got) return total;
        total += got;
      }
    },
  };
}

const shown = (page: NewsPage): ShownArticle[] => [...COLUMNS.flatMap((column) => page.columns[column]), ...page.unrated];
const titles = (articles: ShownArticle[]) => articles.map((a) => a.title);
const item = (title: string, path: string, at = "2026-04-02T10:00:00Z"): Article => ({ title, description: "", url: `https://example.invalid/${path}`, publishedAt: at });

describe("an outlet's lean", () => {
  it("is found by its address whatever the subdomain, and never guessed at", () => {
    expect(leanOf("https://www.nytimes.com")).toBe("lean_left");
    expect(leanOf("https://edition.cnn.com/world")).toBe("lean_left");
    expect(leanOf("", "https://www.foxnews.com/us/story")).toBe("right");   // the article's own address, when the source has none
    expect(leanOf("https://notcnn.com")).toBeNull();
    expect(leanOf("https://www.smh.com.au")).toBeNull();
    expect(domainOf("https://WWW.Reuters.com/a")).toBe("reuters.com");
  });

  it("gives each outlet one rating, each rating a column and a label, and calls center Unbiased", () => {
    for (const [domain, lean] of LEAN_BY_DOMAIN) {
      expect(domainOf(`https://${domain}`)).toBe(domain);
      expect(COLUMNS).toContain(COLUMN_OF[lean]);
      expect(LEAN_LABELS[lean]).toBeTruthy();
    }
    expect(LEAN_LABELS.center).toBe("Unbiased");
  });
});

describe("the outlets' own feeds", () => {
  const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>
    <item><title>Bridge &amp; tunnel <b>reopen</b></title><link>https://example.invalid/a</link>
      <description><![CDATA[<p>After   two years of&nbsp;repairs.</p>]]></description><pubDate>Wed, 01 Apr 2026 10:00:00 GMT</pubDate></item>
    <item><title>No link here</title></item>
    <item><title>Not a web address</title><link>javascript:alert(1)</link></item>
  </channel></rss>`;
  const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Rates held</title><link rel="alternate" href="https://example.invalid/b"/>
    <summary>The bank kept rates.</summary><updated>2026-04-01T12:30:00+02:00</updated></entry></feed>`;

  it("are read as plain words, with their times in one form, keeping only what a reader could open", () => {
    expect(parseFeed(RSS)).toEqual([{ title: "Bridge & tunnel reopen", description: "After two years of repairs.", url: "https://example.invalid/a", publishedAt: "2026-04-01T10:00:00Z" }]);
    expect(parseFeed(ATOM)).toEqual([{ title: "Rates held", description: "The bank kept rates.", url: "https://example.invalid/b", publishedAt: "2026-04-01T10:30:00Z" }]);
  });

  it("refuse what is not a feed, rather than calling it empty news", () => {
    expect(() => parseFeed("<html><body>Sign in</body></html>")).toThrow(FeedError);
    expect(() => parseFeed("just words")).toThrow(FeedError);
    expect(() => parseFeed('<!DOCTYPE rss [<!ENTITY x "y">]><rss><channel/></rss>')).toThrow(/entities/);
    expect(parseFeed("<rss><channel></channel></rss>")).toEqual([]);   // a real feed with nothing in it
  });

  it("cover every topic with all three columns, from outlets that are all rated", () => {
    for (const outlet of OUTLETS) expect(leanOf(`https://${outlet.domain}`), outlet.domain).not.toBeNull();
    for (const topic of TOPICS) {
      const columns = new Set(feedsFor(topic.id).map((feed) => COLUMN_OF[leanOf(`https://${feed.domain}`)!]));
      expect([...columns].sort(), topic.id).toEqual(["center", "left", "right"]);
    }
  });

  it("can be turned off", () => {
    const env = (value?: string) => ({ NEWS_FEEDS: value }) as unknown as NodeJS.ProcessEnv;
    expect(feedsEnabled(env())).toBe(true);
    expect(feedsEnabled(env("off"))).toBe(false);
    expect(feedsEnabled(env("FALSE"))).toBe(false);
  });
});

describe("GNews's answer", () => {
  it("keeps only headlines a reader could open, and is a failure when unreadable", () => {
    const read = readGnews({ articles: [
      { title: " Probe lands ", description: "On the far side.", url: "https://example.invalid/p", publishedAt: "2026-04-02T09:00:00Z", source: { name: "Example Wire", url: "https://example.invalid" } },
      { title: "", url: "https://example.invalid/q" },
      { title: "Not a web address", url: "ftp://example.invalid/r" },
    ] });
    expect(read).toEqual([{ title: "Probe lands", description: "On the far side.", url: "https://example.invalid/p", publishedAt: "2026-04-02T09:00:00Z", sourceName: "Example Wire", sourceUrl: "https://example.invalid" }]);
    expect(() => readGnews({ error: "nope" })).toThrow(NewsApiError);
  });
});

describe("who else is reporting a story", () => {
  const quake = article("Magnitude 7.1 earthquake strikes off Hokkaido coast", "www.reuters.com", "2026-04-02T10:00:00Z", "A tsunami advisory was issued for northern Japan.");
  const quakeToo = article("Tsunami advisory after magnitude 7.1 earthquake off Hokkaido", "www.foxnews.com", "2026-04-02T10:30:00Z");
  const quakeSister = article("Hokkaido earthquake of magnitude 7.1 rattles markets", "www.foxbusiness.com", "2026-04-02T10:40:00Z");
  const quakeOld = article("Magnitude 7.1 earthquake strikes off Hokkaido coast, advisory issued", "www.npr.org", "2026-03-20T10:00:00Z");
  const fillers = Array.from({ length: 12 }, (_, n) => article(`Filler story number ${n} about subject${n}`, `www.site${n}.example`));

  it("finds the same story told in different words by different newsrooms", () => {
    const index = new StoryIndex([quake, quakeToo, ...fillers]);
    expect(index.alsoReported(quake).map((a) => a.url)).toEqual([quakeToo.url]);
    expect(index.alsoReported(quakeToo).map((a) => a.url)).toEqual([quake.url]);
    expect(index.alsoReported(fillers[0])).toEqual([]);
  });

  it("does not let a shared name alone make two reports the same story", () => {
    const a = article("Hokkaido ski resorts report record season", "www.bbc.com");
    const index = new StoryIndex([quake, a, ...fillers]);
    expect(index.alsoReported(quake)).toEqual([]);
  });

  it("never lets a newsroom corroborate itself, nor its sister site, and an old story is not this story", () => {
    const own = article("Earthquake of magnitude 7.1 off Hokkaido: what we know", "www.reuters.com", "2026-04-02T11:00:00Z");
    const index = new StoryIndex([quakeToo, quakeSister, own, quake, quakeOld, ...fillers]);
    expect(index.alsoReported(quake).map(newsroomOf)).toEqual(["foxnews.com"]);   // one report per newsroom; Fox Business is Fox
    expect(newsroomOf({ url: "https://edition.cnn.com/x" })).toBe("cnn.com");
    expect(newsroomOf({ url: "https://www.bbc.co.uk/news/1" })).toBe("bbc.com");
    expect(newsroomOf({ url: "https://www.smh.com.au/a" })).toBe("smh.com.au");
  });

  it("compares the words that tell stories apart", () => {
    expect([...wordsOf("Trump's 4,000 troops: what the report says about Kyiv")].sort()).toEqual(["4000", "kyiv", "troops", "trump"]);
    expect(wordsOf("The latest news: live updates")).toEqual(new Set());
  });
});

describe("a report's reliability", () => {
  const report = article("Port strike enters second week as talks stall", "www.reuters.com");
  const fox = article("Talks stall as port strike enters its second week", "www.foxnews.com");
  const times = article("Port strike: second week begins with talks stalled", "www.nytimes.com");
  const hill = article("Port strike drags into second week", "www.thehill.com");

  it("shows the AI's score and reasons as given, with what the score rests on taken from the matching reports", () => {
    expect(describeReliability(report, [], { score: 41, reasons: ["Names its sources."] })).toMatchObject({ score: 41, label: "Single report", band: "plain", pending: false, reasons: ["Names its sources."] });
    expect(describeReliability(report, [fox], { score: 12, reasons: ["r"] })).toMatchObject({ label: "Corroborated", band: "weak", alsoCount: 1 });
    expect(describeReliability(report, [fox, times], { score: 88, reasons: ["r"] })).toMatchObject({ label: "Widely corroborated", band: "strong" });   // every side
    expect(describeReliability(report, [fox, times, hill], { score: 70, reasons: ["r"] }).label).toBe("Widely corroborated");
    expect(describeReliability(report, [fox], { score: 50, reasons: ["r"] }).alsoReported[0]).toMatchObject({ source: "www.foxnews.com", leanLabel: "Right", title: fox.title });
  });

  it("has no number until the AI has scored it, and says so", () => {
    expect(describeReliability(report, [fox], null)).toMatchObject({ score: null, pending: true, band: "none", label: "Corroborated", reasons: [NOT_SCORED_YET], how: null });
  });

  it("never gives an opinion a number, even if one is offered", () => {
    const opinion = { ...article("The port strike is a failure of leadership", "www.nytimes.com"), url: "https://www.nytimes.com/opinion/port-strike" };
    expect(describeReliability(opinion, [fox], { score: 90, reasons: ["r"] })).toMatchObject({ score: null, label: "Opinion", pending: false, band: "none" });
    expect(isOpinion({ title: "Opinion: the bridge took too long", url: "https://example.invalid/a" })).toBe(true);
    expect(isOpinion({ title: "JANE Q. PUBLIC: Now is the time to act", url: "https://example.invalid/a" })).toBe(true);
    expect(isOpinion({ title: "BREAKING NEWS: bridge reopens", url: "https://example.invalid/a" })).toBe(false);
    expect(isOpinion({ title: "Bridge reopens", url: "https://example.invalid/news/a" })).toBe(false);
  });

  it("calls a story one side is reporting and the other is not a blindspot, from three rated reports, four in five on that side", () => {
    const cnn = article("Port strike talks stall again", "edition.cnn.com");
    const vox = article("The port strike, explained", "www.vox.com");
    const guardian = article("Port strike: second week", "www.theguardian.com");
    const reuters = article("Port strike enters second week", "www.reuters.com");
    const left = article("Strike at the port goes on", "www.nytimes.com");
    expect(blindspotOf(left, [cnn, vox])).toBe("left");
    expect(blindspotOf(fox, [article("Port strike drags on", "www.breitbart.com"), article("Port strike", "nypost.com")])).toBe("right");
    expect(blindspotOf(left, [cnn])).toBeNull();   // (too few to say)
    expect(blindspotOf(left, [cnn, vox, fox])).toBeNull();   // (the other side has it too)
    expect(blindspotOf(left, [cnn, vox, guardian, reuters])).toBe("left");   // (four in five)
    expect(blindspotOf(left, [cnn, vox, reuters])).toBeNull();   // (three in four)
    expect(blindspotOf(left, [cnn, article("A site nobody rated", "www.site.example"), article("Another", "www.other.example")])).toBeNull();   // (unrated outlets are neither)
    const opinion = { ...article("The port strike shames us all", "www.vox.com"), url: "https://www.vox.com/opinion/port" };
    expect(blindspotOf(left, [cnn, opinion])).toBeNull();   // (an opinion piece is not a report)
    expect(describeReliability(left, [cnn, vox], { score: 60, reasons: ["r"] }).blindspot).toBe("left");
    expect(describeReliability(left, [cnn, fox], { score: 60, reasons: ["r"] }).blindspot).toBeNull();
    expect(BLINDSPOT_WORDS.left).toContain("among the outlets WePeep reads");
  });

  it("knows what a score was worked out from, so another newsroom or side joining is noticed", () => {
    expect([basis([]), basis([fox]), basis([fox, times]), basis([fox, article("x", "www.site.example")])]).toEqual(["0:0", "1:1", "2:2", "2:1"]);
  });

  it("sends the AI the report and who else reports it, and nothing more", () => {
    const sent = JSON.parse(requestFor([forTheAi("abc", { ...report, description: "d".repeat(900) }, [fox])]).split("\n")[1]);
    expect(sent).toEqual([{ id: "abc", outlet: "www.reuters.com", headline: report.title, summary: "d".repeat(300), also_reported_by: [{ outlet: "www.foxnews.com", side: "right", headline: fox.title }] }]);
  });
});

describe("the AI's answer", () => {
  const asked = new Set(["a", "b", "c"]);
  it("is kept only where it is a whole answer about a report that was asked about", () => {
    const reply = JSON.stringify({ scores: [
      { id: "a", score: 62.4, reasons: ["Two newsrooms report it.", "It <b>names</b> its source."] },
      { id: "b", score: 140, reasons: ["Out of range."] },
      { id: "z", score: 50, reasons: ["Nobody asked about this one."] },
      { id: "c", score: 20, reasons: [] },
      { id: "a", score: 1, reasons: ["A second answer for the same report."] },
    ] });
    expect([...readReply(reply, asked)]).toEqual([["a", { score: 62, reasons: ["Two newsrooms report it.", "It names its source."] }]]);
  });

  it("drops a reason about the outlet's standing", () => {
    const reply = `Here you go: [{"id": "a", "score": 80, "reasons": ["A reputable outlet.", "Three newsrooms report it."]}, {"id": "b", "score": 80, "reasons": ["From a trusted source."]}]`;
    expect([...readReply(reply, asked)]).toEqual([["a", { score: 80, reasons: ["Three newsrooms report it."] }]]);
  });

  it("gives nothing when it is not a list of scores", () => {
    for (const reply of ["I'm sorry, I can't help with that.", "{}", '{"scores": "high"}', "[1, 2, 3]", ""]) expect(readReply(reply, asked).size).toBe(0);
  });
});

describe("the News page", () => {
  let w: World;
  beforeEach(() => {
    w = world();
  });

  it("puts each headline in the column of its outlet, and lists unrated ones apart", async () => {
    w.state.results.business = [article("Rates held", "www.reuters.com"), article("Markets slip", "www.foxbusiness.com"), article("Jobs report", "www.nytimes.com"),
      article("Mine reopens", "www.smh.com.au"), article("Strike vote", "www.jacobin.com"), article("Tax plan", "www.breitbart.com")];
    const page = await w.service.page("business");
    expect({ left: titles(page.columns.left).sort(), center: titles(page.columns.center), right: titles(page.columns.right).sort() }).toEqual({ left: ["Jobs report", "Strike vote"], center: ["Rates held"], right: ["Markets slip", "Tax plan"] });
    expect(titles(page.unrated)).toEqual(["Mine reopens"]);
    expect(page.columns.center[0].leanLabel).toBe("Unbiased");
    expect(page.unrated[0].lean).toBeNull();
    expect([page.topic, page.notice]).toEqual(["business", null]);
    expect(page.topics.map((topic) => topic.id)).toEqual(TOPICS.map((topic) => topic.id));
  });

  it("shows the newest first, the same story from two categories once, and the top stories for an unknown topic", async () => {
    const shared = article("Shared story", "www.bbc.com", "2026-04-02T09:00:00Z");
    w.state.results.general = [shared, article("Older", "www.thehill.com", "2026-04-01T08:00:00Z")];
    w.state.results.world = [shared, article("Newest", "www.reuters.com", "2026-04-02T11:00:00Z")];
    const page = await w.service.page("no-such-topic");
    expect(page.topic).toBe("top");
    expect(titles(page.columns.center)).toEqual(["Newest", "Shared story", "Older"]);
    expect([...w.state.calls].sort()).toEqual(["general", "nation", "world"]);
  });

  it("never causes a second request while the headlines are fresh, and remembers them across a restart", async () => {
    w.state.results.science = [article("Probe lands", "www.npr.org")];
    for (let n = 0; n < 5; n += 1) await w.service.page("science");
    w.later(REFRESH_SECONDS - 60);
    await w.service.page("science");
    expect(w.state.calls).toEqual(["science"]);
    const again = w.newService();
    expect(titles((await again.page("science")).columns.left)).toEqual(["Probe lands"]);
    expect(w.state.calls).toEqual(["science"]);
    expect(again.requestsLeftToday()).toBe(DAILY_REQUEST_BUDGET - 1);
    w.later(120);
    await w.service.page("science");
    expect(w.state.calls).toEqual(["science", "science"]);
  });

  it("asks once when several readers arrive together", async () => {
    w.state.results.health = [article("Trial results", "www.wsj.com")];
    const pages = await Promise.all([w.service.page("health"), w.service.page("health"), w.service.page("health")]);
    expect(w.state.calls).toEqual(["health"]);
    for (const page of pages) expect(titles(page.columns.center)).toEqual(["Trial results"]);
  });

  it("never exceeds the day's budget, which comes back the next day", async () => {
    let page: NewsPage | null = null;
    for (let n = 0; n < DAILY_REQUEST_BUDGET + 10; n += 1) {
      w.later(REFRESH_SECONDS + 1);   // (every view is due a fetch)
      w.state.clock = new Date(`2026-04-03T00:00:${String(n % 60).padStart(2, "0")}Z`);
      delete w.state.store.held.sources["gnews:world"];
      page = await w.newService().page("world");
    }
    expect(w.state.calls).toHaveLength(DAILY_REQUEST_BUDGET);
    expect(page!.notice).toBe(UNAVAILABLE);
    w.state.clock = new Date("2026-04-04T00:00:00Z");
    const next = w.newService();
    await next.page("world");
    expect(w.state.calls).toHaveLength(DAILY_REQUEST_BUDGET + 1);
  });

  it("shows the last headlines, and says so, when a fetch fails; and does not retry on every view", async () => {
    w.state.results.technology = [article("Chip plant", "www.cnbc.com")];
    await w.service.page("technology");
    w.later(REFRESH_SECONDS + 1);
    w.state.results.technology = new NewsApiError("down", "unreachable");
    const page = await w.service.page("technology");
    expect([titles(page.columns.center), page.notice]).toEqual([["Chip plant"], SHOWING_EARLIER]);
    await w.service.page("technology");
    expect(w.state.calls).toHaveLength(2);
    w.later(15 * 60 + 1);
    w.state.results.technology = [article("New chip", "www.cnbc.com")];
    const fixed = await w.service.page("technology");
    expect([titles(fixed.columns.center), fixed.notice]).toEqual([["New chip", "Chip plant"], null]);   // (added to what was there, not put in its place)
  });

  it("says so when there is nothing to show, and invents nothing", async () => {
    w.state.results.science = new NewsApiError("down", "unreachable");
    const page = await w.service.page("science");
    expect(page).toMatchObject({ notice: UNAVAILABLE, columns: { left: [], center: [], right: [] }, unrated: [], updatedAt: null });
    w.state.configured = false;
    const none = await w.newService().page("top");
    expect(none.notice).toBe(UNAVAILABLE);
    expect(w.state.feedCalls).toEqual([]);   // with the feeds off, nobody's server is called at all
  });

  it("stops every request until tomorrow when GNews says the day is used up, and spaces its requests out", async () => {
    await w.service.page("top");   // three categories, one after another, with the clock standing still
    expect(w.state.calls).toEqual(["general", "nation", "world"]);
    expect(w.state.pauses).toEqual([SECONDS_BETWEEN_REQUESTS * 1000, SECONDS_BETWEEN_REQUESTS * 1000]);
    w.state.results.business = new NewsApiError("limit", "quota");
    await w.service.page("business");
    await w.service.page("science");
    expect(w.state.calls).toEqual(["general", "nation", "world", "business"]);
    expect(w.service.requestsLeftToday()).toBe(0);
  });

  it("fills each column from the outlets' own feeds, the newest few of each, up to a ceiling", async () => {
    w.state.feedsOn = true;
    w.state.configured = false;   // (no API key at all: the page is made of the feeds alone)
    w.state.feedResults[w.feedOf("foxnews.com", "science")] = [item("Rocket test", "f1")];
    w.state.feedResults[w.feedOf("bbc.com", "science")] = [item("Fossil found", "b1")];
    w.state.feedResults[w.feedOf("theguardian.com", "science")] = [item("Reef study", "g1")];
    const page = await w.service.page("science");
    const seen = Object.fromEntries(COLUMNS.map((column) => [column, page.columns[column].map((a) => [a.source, a.title, a.leanLabel])]));
    expect(seen).toEqual({ left: [["The Guardian", "Reef study", "Leans left"]], center: [["BBC News", "Fossil found", "Unbiased"]], right: [["Fox News", "Rocket test", "Right"]] });
    expect(page.notice).toBeNull();
    expect([...w.state.feedCalls].sort()).toEqual(feedsFor("science").map((feed) => feed.address).sort());
    expect(w.state.calls).toEqual([]);

    // a screenful of a column, and no more, until the reader asks for older ones
    w.state.feedResults[w.feedOf("nypost.com", "health")] = Array.from({ length: 20 }, (_, n) => item(`Story ${n}`, `n${n}`, `2026-04-02T${String(n).padStart(2, "0")}:00:00Z`));
    const health = await w.service.page("health");
    expect(titles(health.columns.right)).toEqual(Array.from({ length: ARTICLES_PER_COLUMN }, (_, n) => `Story ${19 - n}`));
    expect(health.older).toBe(true);
    const allOfIt = await w.service.page("health", null, { more: 1 });
    expect([titles(allOfIt.columns.right), allOfIt.older]).toEqual([Array.from({ length: 20 }, (_, n) => `Story ${19 - n}`), false]);
    w.state.configured = true;
    w.state.results.business = Array.from({ length: ARTICLES_PER_COLUMN + 7 }, (_, n) => article(`Wire ${n}`, "www.reuters.com"));
    const business = await w.service.page("business");
    expect([business.columns.center.length, business.older]).toEqual([ARTICLES_PER_COLUMN, true]);
    expect((await w.service.page("business", null, { more: 1 })).columns.center).toHaveLength(ARTICLES_PER_COLUMN + 7);
    expect((await w.service.page("business", null, { more: 9999 })).columns.center).toHaveLength(ARTICLES_PER_COLUMN + 7);   // (asking for too much is asking for all there is)
    // a search is given out the same way
    const sought = await w.service.page("business", "wire");
    expect([sought.columns.center.length, sought.older]).toEqual([ARTICLES_PER_COLUMN, true]);
    expect((await w.service.page("business", "wire", { more: 1 })).older).toBe(false);
  });

  it("gives every outlet its turn in a screenful, however much another one publishes", async () => {
    w.state.feedsOn = true;
    w.state.configured = false;
    // two outlets of the same column: one has twenty headlines today, the other three from yesterday
    w.state.feedResults[w.feedOf("nypost.com", "health")] = Array.from({ length: 20 }, (_, n) => item(`Busy ${n}`, `p${n}`, `2026-04-02T${String(n).padStart(2, "0")}:00:00Z`));
    w.state.feedResults[w.feedOf("foxnews.com", "health")] = Array.from({ length: 3 }, (_, n) => item(`Quiet ${n}`, `q${n}`, `2026-04-01T${String(n).padStart(2, "0")}:00:00Z`));
    const first = await w.service.page("health");
    // the busy outlet's newest few, then the quiet outlet's, and only then more from the busy one
    expect(titles(first.columns.right).slice(0, ARTICLES_PER_FEED + 3)).toEqual([...Array.from({ length: ARTICLES_PER_FEED }, (_, n) => `Busy ${19 - n}`), "Quiet 2", "Quiet 1", "Quiet 0"]);
    expect([first.columns.right.length, first.older]).toEqual([ARTICLES_PER_COLUMN, true]);
    const second = await w.service.page("health", null, { more: 1 });
    expect([second.columns.right.length, second.older]).toEqual([23, false]);
    expect(titles(second.columns.right).slice(0, ARTICLES_PER_COLUMN)).toEqual(titles(first.columns.right));   // (what was on the page stays where it was)
  });

  it("adds what a source gives to what it gave before, and lets a headline go a week after it was published", async () => {
    w.state.feedsOn = true;
    w.state.configured = false;
    const feed = w.feedOf("bbc.com", "science");
    w.state.feedResults[feed] = [item("Fossil found", "b1", "2026-04-02T09:00:00Z"), item("Tide tables", "b3", "2026-04-01T08:00:00Z"), item("No date on this one", "b0", "")];
    expect(titles((await w.service.page("science")).columns.center)).toEqual(["Fossil found", "Tide tables", "No date on this one"]);

    // half an hour on, the feed lists other things: what it listed before is still on the page, under the newer one
    w.later(FEED_REFRESH_SECONDS + 1);
    w.state.feedResults[feed] = [item("Comet seen", "b2", "2026-04-02T12:20:00Z"), item("Fossil found: more bones", "b1", "2026-04-02T09:00:00Z")];
    const added = ["Comet seen", "Fossil found: more bones", "Tide tables"];   // (told as it is told now; one with no date goes when the feed drops it)
    expect(titles((await w.service.page("science")).columns.center)).toEqual(added);
    expect(titles((await w.newService().page("science", null, { fetch: false })).columns.center)).toEqual(added);   // kept across a restart

    // a week after they were published, the old ones are let go as the feed is read again
    w.state.clock = new Date(Date.parse("2026-04-02T10:00:00Z") + KEEP_DAYS * 86_400_000);
    w.state.feedResults[feed] = [item("Probe lands", "b4", "2026-04-09T09:00:00Z")];
    expect(titles((await w.service.page("science")).columns.center)).toEqual(["Probe lands", "Comet seen"]);
  });

  it("holds no more of one source than it has room for, the newest of it", async () => {
    w.state.feedsOn = true;
    w.state.configured = false;
    const feed = w.feedOf("npr.org", "science");
    const batch = (from: number) => Array.from({ length: 100 }, (_, n) => item(`Report ${from + n}`, `r${from + n}`, new Date(Date.parse("2026-04-01T00:00:00Z") + (from + n) * 60_000).toISOString()));
    w.state.feedResults[feed] = batch(0);
    await w.service.page("science");
    w.later(FEED_REFRESH_SECONDS + 1);
    w.state.feedResults[feed] = batch(100);
    await w.service.page("science");
    const held = w.state.store.held.sources[feed].articles.map((one) => one.title);
    expect(held).toHaveLength(MAX_HELD_PER_SOURCE);
    expect([held[0], held[MAX_HELD_PER_SOURCE - 1]]).toEqual(["Report 199", `Report ${200 - MAX_HELD_PER_SOURCE}`]);
  });

  it("asks a feed again only when it is due, and one outlet's feed failing does not take the page down", async () => {
    w.state.feedsOn = true;
    w.state.configured = false;
    w.state.feedResults[w.feedOf("thehill.com", "us")] = [item("Vote scheduled", "h1")];
    w.state.feedResults[w.feedOf("nytimes.com", "us")] = new FeedError("HTTP 503");
    w.state.feedResults[w.feedOf("npr.org", "us")] = new Error("something odd");
    const page = await w.service.page("us");
    expect([titles(page.columns.center), page.notice]).toEqual([["Vote scheduled"], null]);
    const asked = w.state.feedCalls.length;
    expect(asked).toBe(feedsFor("us").length);
    w.later(FEED_REFRESH_SECONDS - 30);
    await w.service.page("us");
    await w.newService().page("us");
    // only the two that failed are asked again (a failure is retried after a quarter of an hour): once by this server,
    // once by the restarted one, which was never told of the failure. The feeds that answered are not due yet.
    expect(w.state.feedCalls.length).toBe(asked + 4);
    w.later(60);
    await w.service.page("us");
    expect(w.state.feedCalls.length).toBe(asked + 4 + feedsFor("us").length - 2);   // now the ones that answered are due
  });

  it("gives a headline no number until the AI has scored it, and then the AI's number and reasons", async () => {
    w.state.feedsOn = true;
    const quake = "Magnitude 7.1 earthquake strikes off Hokkaido coast";
    w.state.results.world = [article(quake, "www.reuters.com"), ...Array.from({ length: 9 }, (_, n) => article(`Filler story number ${n} about topic${n}`, `www.site${n}.example`))];
    w.state.feedResults[w.feedOf("foxnews.com", "world")] = [{ title: "Tsunami advisory after magnitude 7.1 earthquake off Hokkaido coast", description: "word ".repeat(100), url: "https://example.invalid/fox-quake", publishedAt: "2026-04-02T10:30:00Z" }];
    w.state.feedResults[w.feedOf("npr.org", "science")] = [{ title: "Hokkaido earthquake: what a magnitude 7.1 quake off the coast means", description: "", url: "https://example.invalid/npr-quake", publishedAt: "2026-04-02T11:00:00Z" }];   // held under another topic: it still counts
    await w.service.page("science");
    const page = await w.service.page("world");
    let wire = page.columns.center.find((a) => a.title === quake)!;
    expect(wire.reliability).toMatchObject({ score: null, pending: true, band: "none", label: "Widely corroborated", reasons: [NOT_SCORED_YET] });
    expect(wire.reliability.alsoReported.map((o) => o.source).sort()).toEqual(["Fox News", "NPR"]);
    expect(page.scoring).toBe(true);
    expect(w.state.aiRequests).toEqual([]);   // a reader never waits on the AI

    await w.scoreAll(w.service);
    const scored = await w.service.page("world");
    wire = scored.columns.center.find((a) => a.title === quake)!;
    expect(wire.reliability).toMatchObject({ score: 70, pending: false, band: "strong", reasons: ["Seen by 2 other newsrooms."] });
    expect(wire.reliability.how).toContain("AI");
    const lone = scored.unrated.find((a) => a.title.startsWith("Filler story"))!;
    expect(lone.reliability).toMatchObject({ score: 30, label: "Single report", band: "plain" });
    expect(scored.scoring).toBe(false);
    const sent = w.state.aiRequests.flat().find((r) => r.headline === quake)!;
    expect(sent.outlet).toBe("www.reuters.com");
    expect(sent.also_reported_by.map((o) => [o.outlet, o.side]).sort()).toEqual([["Fox News", "right"], ["NPR", "left"]]);
    const fox = scored.columns.right[0];
    expect(fox.id).toHaveLength(16);
    expect(fox.description.length).toBeLessThanOrEqual(180);
    expect(fox.summary.length).toBeGreaterThan(fox.description.length);
    expect(fox.summary.length).toBeLessThanOrEqual(700);
    const again = await w.newService().page("world");
    expect(again.columns.center.find((a) => a.title === quake)!.reliability.score).toBe(70);   // scores survive a restart
  });

  it("asks the AI a few reports at a time, in the background, within an hourly allowance", async () => {
    const sites = ["www.reuters.com", "www.cnbc.com", "www.nytimes.com", "www.foxnews.com"];
    w.state.results.business = Array.from({ length: AI_BATCH + 2 }, (_, n) => article(`Company ${n} reports results for quarter ${n}`, sites[n % 4]));
    await w.service.page("business");
    expect(await w.service.scoreDue()).toBe(AI_BATCH);
    expect(await w.service.scoreDue()).toBe(0);   // not again straight away: the requests are spaced out
    w.later(AI_SECONDS_BETWEEN_CALLS + 1);
    expect(await w.service.scoreDue()).toBe(2);
    w.later(AI_SECONDS_BETWEEN_CALLS + 1);
    expect(await w.service.scoreDue()).toBe(0);   // nothing waiting: the AI is not asked
    expect(w.state.aiRequests.map((request) => request.length)).toEqual([AI_BATCH, 2]);
    await w.service.page("business");
    w.later(AI_SECONDS_BETWEEN_CALLS + 1);
    expect(await w.service.scoreDue()).toBe(0);   // a report already scored is not scored again
    expect(w.state.aiRequests).toHaveLength(2);

    w.state.feedsOn = true;
    w.state.configured = false;
    const feed = w.feedOf("nypost.com", "health");
    for (let n = 0; n < AI_CALLS_PER_HOUR + 5; n += 1) {   // a great many more reports than an hour's allowance
      w.state.feedResults[feed] = Array.from({ length: ARTICLES_PER_FEED }, (_, k) => item(`Study ${n}-${k} finds result ${k}`, `s${n}x${k}`));
      delete w.state.store.held.sources[feed];
      w.state.store.held.version = `reset-${n}`;
      await w.service.page("health");
      w.later(AI_SECONDS_BETWEEN_CALLS + 1);
      await w.service.scoreDue();
    }
    expect(w.state.aiRequests.length).toBe(AI_CALLS_PER_HOUR);   // never more than the hour's allowance
    w.later(3601);
    expect(await w.service.scoreDue()).toBeGreaterThan(0);
  });

  it("makes nothing up when the AI refuses, and leaves it alone for a while", async () => {
    for (const [refusal, wait] of [[new ProviderBusy("busy"), 2 * 60], [new ProviderRefused("no"), 60 * 60], [new Error("odd"), 5 * 60]] as const) {
      w = world();
      w.state.results.world = [article("Port strike enters second week", "www.reuters.com")];
      w.state.aiAnswer = refusal;
      await w.service.page("world");
      expect(await w.service.scoreDue()).toBe(0);
      expect(w.state.aiRequests).toHaveLength(1);
      expect(await w.service.scoreDue()).toBe(0);
      expect(w.state.aiRequests).toHaveLength(1);   // not asked again straight away
      const page = await w.service.page("world");
      expect([shown(page)[0].reliability.score, page.scoring]).toEqual([null, false]);
      w.later(wait - 5);
      await w.service.scoreDue();
      expect(w.state.aiRequests).toHaveLength(1);
      w.later(10);
      w.state.aiAnswer = null;
      expect(await w.service.scoreDue()).toBe(1);   // asked again once the wait is over
      expect(shown(await w.service.page("world"))[0].reliability.score).toBe(30);
    }
  });

  it("asks only once more when an answer cannot be read, and gives no number without the AI", async () => {
    w.state.results.world = [article("Port strike enters second week", "www.reuters.com")];
    w.state.aiAnswer = "I'm sorry, I can't help with that.";
    await w.service.page("world");
    for (let n = 0; n < 3; n += 1) expect(await w.scoreAll(w.service)).toBe(0);
    expect(w.state.aiRequests).toHaveLength(2);
    expect(shown(await w.service.page("world"))[0].reliability.score).toBeNull();

    w = world();
    w.state.aiOn = false;
    w.state.results.world = [article("Port strike enters second week", "www.reuters.com")];
    const page = await w.service.page("world");
    expect(await w.service.scoreDue()).toBe(0);
    expect(w.state.aiRequests).toEqual([]);
    expect([shown(page)[0].reliability.score, shown(page)[0].reliability.pending, page.scoring]).toEqual([null, true, false]);
  });

  it("never sends an opinion to the AI, and scores a story again once others pick it up", async () => {
    const strike = article("Port strike enters second week as talks stall", "www.reuters.com");
    const opinion = { ...article("The port strike is a failure of leadership", "www.nytimes.com"), url: "https://www.nytimes.com/opinion/port-strike" };
    w.state.results.world = [strike, opinion, ...Array.from({ length: 8 }, (_, n) => article(`Filler story number ${n} about topic${n}`, `www.site${n}.example`))];
    await w.service.page("world");
    await w.scoreAll(w.service);
    const headlines = w.state.aiRequests.flat().map((r) => r.headline);
    expect(headlines).toContain(strike.title);
    expect(headlines).not.toContain(opinion.title);
    let page = await w.service.page("world");
    expect(shown(page).find((a) => a.title === opinion.title)!.reliability).toMatchObject({ score: null, label: "Opinion", pending: false });
    expect(shown(page).find((a) => a.title === strike.title)!.reliability.score).toBe(30);

    w.later(REFRESH_SECONDS + 1);   // later, another newsroom has the story
    w.state.results.world = [...(w.state.results.world as Article[]), article("Talks stall as port strike enters its second week", "www.foxnews.com")];
    page = await w.service.page("world");
    expect(shown(page).find((a) => a.title === strike.title)!.reliability.score).toBe(30);   // the earlier score is shown meanwhile
    await w.scoreAll(w.service);
    page = await w.service.page("world");
    expect(shown(page).find((a) => a.title === strike.title)!.reliability.score).toBe(50);
  });

  it("scores the topics people are reading even when another process draws the pages", async () => {
    w.state.results.world = [article("Port strike enters second week", "www.reuters.com")];
    await w.service.page("world");                       // the web server draws the page...
    const worker = w.newService();                       // ...and a separate worker does the scoring
    w.later(AI_SECONDS_BETWEEN_CALLS + 1);
    expect(await worker.scoreDue()).toBe(1);
    expect(shown(await w.service.page("world"))[0].reliability.score).toBe(30);   // the web server sees the score
    expect(w.state.calls).toEqual(["world"]);            // the worker fetched nothing
  });

  it("searches everything held, on every topic, at no cost to anyone", async () => {
    w.state.feedsOn = true;
    w.state.results.business = [article("Copper prices climb as mine strike spreads", "www.reuters.com"), article("Bank raises rates", "www.cnbc.com")];
    w.state.results.science = [article("Copper alloy kills hospital bacteria, study finds", "www.npr.org")];
    w.state.feedResults[w.feedOf("foxnews.com", "health")] = [{ title: "Hospitals test copper door handles", description: "A trial in two wards.", url: "https://example.invalid/copper", publishedAt: "2026-04-02T09:00:00Z" }];
    for (const topic of ["business", "science", "health"]) await w.service.page(topic);
    const [calls, feedCalls] = [w.state.calls.length, w.state.feedCalls.length];
    const found = await w.service.page("business", "  COPPER ");
    expect(found.query).toBe("COPPER");
    expect(titles(shown(found)).sort()).toEqual(["Copper alloy kills hospital bacteria, study finds", "Copper prices climb as mine strike spreads", "Hospitals test copper door handles"]);
    expect(titles(found.columns.right)).toEqual(["Hospitals test copper door handles"]);   // still in the column of the outlet
    expect([w.state.calls.length, w.state.feedCalls.length]).toEqual([calls, feedCalls]);
    expect(titles(shown(await w.service.page("top", "copper bacteria")))).toEqual(["Copper alloy kills hospital bacteria, study finds"]);
    expect(shown(await w.service.page("top", "hospital"))).toHaveLength(2);
    expect(titles(shown(await w.service.page("top", "fox news")))).toEqual(["Hospitals test copper door handles"]);
    const nothing = await w.service.page("top", "zeppelin");
    expect([shown(nothing), nothing.notice]).toEqual([[], "No headlines match “zeppelin”."]);
    expect((await w.service.page("business", "   ")).query).toBe("");
  });

  it("gives Home a few headlines, a turn from each column, with the reliability the News page shows", async () => {
    w.state.results.general = [article("Left one", "www.vox.com", "2026-04-02T11:00:00Z"), article("Left two", "www.jacobin.com", "2026-04-02T10:00:00Z"), article("Middle one", "www.reuters.com", "2026-04-02T09:00:00Z"),
      article("Right one", "www.foxnews.com", "2026-04-02T08:00:00Z"), article("Unrated one", "www.smh.com.au", "2026-04-02T11:30:00Z")];
    expect((await w.service.headlines()).headlines).toEqual([]);   // Home never makes a newsroom's server wait on it: nothing held, nothing shown
    expect(w.state.calls).toEqual([]);
    await w.service.page("top");
    const brief = await w.service.headlines();
    expect(brief.headlines.map((h) => h.title)).toEqual(["Left one", "Middle one", "Right one", "Left two"]);
    expect(brief.headlines.map((h) => h.leanLabel)).toEqual(["Left", "Unbiased", "Right", "Left"]);
    expect(brief.headlines.every((h) => h.reliability.score === null)).toBe(true);
    expect((await w.service.headlines(2)).headlines.map((h) => h.title)).toEqual(["Left one", "Middle one"]);
    await w.scoreAll(w.service);
    const onThePage = new Map(shown(await w.service.page("top")).map((a) => [a.id, a.reliability]));
    for (const headline of (await w.service.headlines()).headlines) {
      expect(typeof headline.reliability.score).toBe("number");
      expect(headline.reliability.score).toBe(onThePage.get(headline.id)!.score);
    }
    // (each with its summary and time, for its card among Home's posts)
    expect(brief.headlines[0].publishedAt).toBe("2026-04-02T11:00:00Z");
    expect(typeof brief.headlines[0].description).toBe("string");
  });

  it("opens one story by its id, from everything held, with the same reliability (its own page, since 22 October 2026)", async () => {
    w.state.results.general = [article("Left one", "www.vox.com", "2026-04-02T11:00:00Z"), article("Middle one", "www.reuters.com", "2026-04-02T09:00:00Z")];
    await w.service.page("top");
    await w.scoreAll(w.service);
    const [first] = (await w.service.headlines()).headlines;
    const story = await w.service.article(first.id);
    expect([story?.title, story?.leanLabel, story?.reliability.score]).toEqual([first.title, first.leanLabel, first.reliability.score]);
    expect(await w.service.article("0000000000000000")).toBeNull();
  });
});
