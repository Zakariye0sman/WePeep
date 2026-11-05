// What the News page shows: current headlines for a topic, in three columns by the lean of the outlet (lean.ts).
//
// The headlines have two real sources, pooled:
//   - GNews (gnews.ts) -- top headlines by category. Its free plan allows 100 requests a day for the whole site and one
//     a second, so each category is fetched at most once per REFRESH_SECONDS, at most DAILY_REQUEST_BUDGET times a day
//     in total, and never two at once.
//   - A fixed set of outlets' own public feeds (feeds.ts) -- because GNews carries few outlets rated center or right,
//     and cannot be asked for particular ones. Each feed is fetched at most once per FEED_REFRESH_SECONDS.
//
// Each headline shown carries its Reliability (reliability.ts): a percentage decided by the site's AI (scoring.ts) from
// the report itself and from which OTHER newsrooms, among everything held on every topic, are reporting the same story
// (corroboration.ts) -- with the AI's reasons and those reports listed, so the number is never all a reader has to go
// on. The AI is asked in the background, a few reports at a time (scoreDue); until it has answered, a report has no
// number.
//
// What is fetched is kept in the database (store.ts), so restarting the server costs nothing and a reader only ever
// waits for a source that is due. When a source fails, what it gave last time is shown; when nothing fresh could be
// had at all, the page says so. Nothing is ever invented.
//
// What a source gives is ADDED to what it gave before, not put in its place: a headline that has left an outlet's own
// feed is still held for KEEP_DAYS, and still on the page, further down. The page is given out a screenful at a time
// (ARTICLES_PER_COLUMN to a column); a reader asks for the next ("Show older headlines"). Every screenful takes turns:
// each source's newest few, then each one's next few, so no outlet fills a column however much it publishes.
import { createHash } from "node:crypto";

import { ProviderBusy, ProviderRefused } from "@/lib/factcheck/providers";
import { StoryIndex } from "@/lib/news/corroboration";
import { OUTLETS, feedsFor } from "@/lib/news/feeds";
import { NewsApiError } from "@/lib/news/gnews";
import { COLUMN_OF, COLUMNS, LEAN_LABELS, domainOf, leanOf, type Column } from "@/lib/news/lean";
import { basis as basisOf, describe, forTheAi, isOpinion, type ReportForTheAi } from "@/lib/news/reliability";
import { SYSTEM, readReply, requestFor } from "@/lib/news/scoring";
import type { Held, NewsStore, Score, SourceEntry } from "@/lib/news/store";
import { DEFAULT_TOPIC, TOPICS } from "@/lib/news/topics";
import type { Article, Headline, NewsPage, ShownArticle } from "@/lib/news/types";

// (the page's topics, with what each tab says: lib/news/topics.ts)
export { DEFAULT_TOPIC, TOPICS };
export const REFRESH_SECONDS = 3 * 60 * 60;
export const FEED_REFRESH_SECONDS = 30 * 60;
/** Under GNews's 100, leaving room for a clock that disagrees with theirs. */
export const DAILY_REQUEST_BUDGET = 90;
/** GNews's free plan refuses a second request within the same second. */
export const SECONDS_BETWEEN_REQUESTS = 1.2;
const RETRY_AFTER_FAILURE_SECONDS = 15 * 60;
/** An outlet's turn: its newest few, then its next few, so no single outlet fills its column. */
export const ARTICLES_PER_FEED = 6;
/** A GNews category's turn (what one request to it gives). */
const ARTICLES_PER_CATEGORY = 10;
/** A screenful of a column. The page starts with one; a reader asks for more. */
export const ARTICLES_PER_COLUMN = 18;
const MAX_UNRATED = 9;
/** How many more screenfuls a reader may ask for. */
export const MAX_MORE = 20;
/** How long a headline is held after it was published. */
export const KEEP_DAYS = 7;
const MAX_DESCRIPTION = 180;   // on a card
const MAX_SUMMARY = 700;       // in the reader: the publisher's own summary, never their article
const MAX_QUERY = 100;
/** (bounded with this computer in mind: everything held is compared with everything else, in memory) */
export const MAX_HELD_PER_SOURCE = 100;
/** On Home, beside the feed: a few of the top stories, a turn from each column. */
export const HOME_HEADLINES = 6;

/** Reports put to the AI in one request. */
export const AI_BATCH = 8;
/** The same AI writes the fact-checks: the news never takes all of its allowance... */
export const AI_CALLS_PER_HOUR = 60;
/** ...nor all of a minute's. */
export const AI_SECONDS_BETWEEN_CALLS = 30;
/** A report other newsrooms have since picked up is scored again, but not more often than this. */
const RESCORE_AFTER_SECONDS = 30 * 60;
/** A score is kept as long as its report can be on the page (or the AI would be asked about it twice). */
const SCORES_KEPT_SECONDS = (KEEP_DAYS + 1) * 24 * 60 * 60;
const MAX_WAITING = 400;
const AI_WAIT_AFTER_REFUSAL_SECONDS = 60 * 60;
const AI_WAIT_WHEN_BUSY_SECONDS = 2 * 60;
const AI_WAIT_OTHERWISE_SECONDS = 5 * 60;
/** A topic someone read this recently has its reports scored even when another process serves the pages. */
const ASKED_WINDOW_SECONDS = 60 * 60;
const SAVE_ASKED_EVERY_SECONDS = 10 * 60;
const REFILL_EVERY_SECONDS = 60;

export const UNAVAILABLE = "Couldn't load the news just now. Please try again in a little while.";
export const SHOWING_EARLIER = "These are the last headlines we fetched; newer ones couldn't be loaded just now.";

export type NewsDeps = {
  store: NewsStore;
  fetchCategory: (category: string) => Promise<Article[]>;
  gnewsConfigured: () => boolean;
  fetchFeed: (address: string) => Promise<Article[]>;
  feedsEnabled: () => boolean;
  askAi: (system: string, message: string) => Promise<string>;
  aiConfigured: () => boolean;
  now: () => Date;
  pause: (milliseconds: number) => Promise<void>;
};

type Waiting = { report: ReportForTheAi; basis: string; tries: number };
/** An article and its turn on the page: 0 for its source's newest few, 1 for the next few, and so on. */
type Turned = { article: Article; turn: number };

const cut = (text: string, length: number) => (text.length <= length ? text : `${text.slice(0, length - 1).trimEnd()}…`);
const newestFirst = (a: Article, b: Article) => (b.publishedAt || "").localeCompare(a.publishedAt || "");
const outletOfFeed = new Map(OUTLETS.flatMap((outlet) => Object.values(outlet.feeds).map((address) => [address, outlet] as const)));

/** A report's id: short, stable, and made from its address alone. */
export function articleId(url: string): string {
  return createHash("sha256").update(url, "utf8").digest("hex").slice(0, 16);
}

export class NewsService {
  private held: Held | null = null;
  private readonly retryAt = new Map<string, number>();               // a source -> when a failed fetch may be tried again
  private readonly inflight = new Map<string, Promise<void>>();       // sources being fetched right now
  private gnewsQueue: Promise<unknown> = Promise.resolve();           // GNews requests go one at a time
  private lastRequestAt: number | null = null;
  private stories: StoryIndex | null = null;                          // everything held, ready to be compared
  private pictures: Map<string, string> | null = null;                // story id -> the address of its publisher's picture
  private readonly pages = new Map<string, { fresh: boolean; page: NewsPage }>();
  private readonly wanted = new Map<string, Waiting>();               // reports waiting their turn with the AI
  private aiCalls: number[] = [];                                     // the scoring requests of the last hour
  private aiRetryAt: number | null = null;                            // after the AI refused: when to ask again
  private readonly leftAlone = new Map<string, number>();              // reports the AI twice failed to answer for -> when to try again
  private readonly askedSavedAt = new Map<string, number>();
  private lastRefillAt = 0;
  private asking = false;                                             // the AI is being asked right now

  constructor(private readonly deps: NewsDeps) {}

  private time(): number {
    return this.deps.now().getTime();
  }

  // ---------------------------------------------------------------- what is kept

  /** Loads what is kept, or loads it again if another process has changed it since. */
  private async sync(): Promise<Held> {
    if (!this.held) {
      this.held = await this.deps.store.load();
    } else if ((await this.deps.store.version()) !== this.held.version) {
      this.held = await this.deps.store.load();
      this.changed();
    }
    return this.held;
  }

  /** What is kept, as it is NOW. (Never held in a variable across an `await`: a newer copy may have been loaded.) */
  private get kept(): Held {
    return this.held!;
  }

  private changed(): void {
    this.stories = null;
    this.pictures = null;
    this.pages.clear();
  }

  /**
   * Keeps what a source has just given, added to what it gave before: the headlines it no longer lists stay until they
   * are KEEP_DAYS old (one with no readable date stays only while the source lists it). A headline the source gives
   * again is kept as it is told now. The newest MAX_HELD_PER_SOURCE are kept.
   */
  private async saveSource(key: string, entry: SourceEntry): Promise<void> {
    const oldest = this.time() - KEEP_DAYS * 86_400_000;
    const given = new Set(entry.articles.map((article) => article.url));
    const before = (this.kept.sources[key]?.articles ?? []).filter((article) => !given.has(article.url) && Date.parse(article.publishedAt || "") >= oldest);
    const kept = [...entry.articles, ...before].sort(newestFirst).slice(0, MAX_HELD_PER_SOURCE).map((article) => ({ ...article, description: cut(article.description || "", MAX_SUMMARY) }));
    const saved = { fetchedAt: entry.fetchedAt, articles: kept };
    this.kept.sources[key] = saved;
    const version = await this.deps.store.saveSource(key, saved);
    this.kept.sources[key] = saved;
    this.kept.version = version;
    this.changed();
  }

  private fresh(since: string | undefined, seconds: number): boolean {
    const then = Date.parse(since ?? "");
    return !Number.isNaN(then) && this.time() - then < seconds * 1000;
  }

  private mayTry(key: string): boolean {
    return this.time() >= (this.retryAt.get(key) ?? 0);
  }

  /** Runs one fetch of a source; anyone else who wants the same source meanwhile waits for this one. */
  private once(key: string, work: () => Promise<void>): Promise<void> {
    const running = this.inflight.get(key);
    if (running) return running;
    const started = work().finally(() => this.inflight.delete(key));
    this.inflight.set(key, started);
    return started;
  }

  // ---------------------------------------------------------------- GNews, within the day's budget

  private today(): string {
    return this.deps.now().toISOString().slice(0, 10);
  }

  requestsLeftToday(): number {
    const requests = this.held?.requests ?? { day: "", count: 0 };
    return Math.max(0, DAILY_REQUEST_BUDGET - (requests.day === this.today() ? requests.count : 0));
  }

  /** A GNews category's headlines, fetched if they are due and may be: what is kept (or null), and whether it is fresh. */
  private async category(category: string, fetch: boolean): Promise<{ entry: SourceEntry | null; fresh: boolean }> {
    const key = `gnews:${category}`;
    const kept = () => this.kept.sources[key] ?? null;
    if (this.fresh(kept()?.fetchedAt, REFRESH_SECONDS)) return { entry: kept(), fresh: true };
    if (!fetch || !this.deps.gnewsConfigured() || !this.mayTry(key) || this.requestsLeftToday() <= 0) return { entry: kept(), fresh: false };
    await this.once(key, () => {
      const turn = this.gnewsQueue.then(async () => {
        if (this.fresh(kept()?.fetchedAt, REFRESH_SECONDS) || this.requestsLeftToday() <= 0) return;
        if (this.lastRequestAt !== null) {
          const wait = SECONDS_BETWEEN_REQUESTS * 1000 - (this.time() - this.lastRequestAt);
          if (wait > 0) await this.deps.pause(wait);
        }
        // counted before the call: a request that fails may still have been counted by GNews
        const counted = { day: this.today(), count: (this.kept.requests.day === this.today() ? this.kept.requests.count : 0) + 1 };
        this.kept.requests = counted;
        await this.deps.store.saveRequests(counted);
        this.kept.requests = counted;
        try {
          const articles = await this.deps.fetchCategory(category);
          this.retryAt.delete(key);
          await this.saveSource(key, { fetchedAt: this.deps.now().toISOString(), articles });
        } catch (error) {
          if (error instanceof NewsApiError && error.kind === "quota") {   // their count is ahead of ours: nothing more today
            const used = { day: this.today(), count: DAILY_REQUEST_BUDGET };
            this.kept.requests = used;
            await this.deps.store.saveRequests(used);
            this.kept.requests = used;
          }
          this.retryAt.set(key, this.time() + RETRY_AFTER_FAILURE_SECONDS * 1000);
        } finally {
          this.lastRequestAt = this.time();
        }
      });
      this.gnewsQueue = turn.catch(() => undefined);
      return turn;
    });
    return { entry: kept(), fresh: this.fresh(kept()?.fetchedAt, REFRESH_SECONDS) };
  }

  // ---------------------------------------------------------------- the outlets' own feeds

  /** Fetches the feeds that are due, side by side (they are different servers). One failing never stops the others. */
  private async refreshFeeds(addresses: readonly string[]): Promise<void> {
    await Promise.all(
      addresses.map((address) => {
        const running = this.inflight.get(address);
        if (running) return running;
        if (this.fresh(this.kept.sources[address]?.fetchedAt, FEED_REFRESH_SECONDS) || !this.mayTry(address)) return undefined;
        return this.once(address, async () => {
          try {
            const articles = await this.deps.fetchFeed(address);
            this.retryAt.delete(address);
            await this.saveSource(address, { fetchedAt: this.deps.now().toISOString(), articles });
          } catch {
            this.retryAt.set(address, this.time() + RETRY_AFTER_FAILURE_SECONDS * 1000);   // one outlet's odd feed never takes the page down
          }
        });
      }),
    );
  }

  // ---------------------------------------------------------------- who else is reporting it

  /** Every article held, on every topic and from every source, each with the outlet it came from. */
  private storyIndex(): StoryIndex {
    if (!this.stories) {
      const everything: Article[] = [];
      for (const [key, entry] of Object.entries(this.kept.sources)) {
        if (key.startsWith("gnews:")) {
          everything.push(...entry.articles);
        } else {
          const outlet = outletOfFeed.get(key);
          if (outlet) everything.push(...entry.articles.map((article) => ({ ...article, sourceName: outlet.name, sourceUrl: `https://${outlet.domain}` })));
        }
      }
      this.stories = new StoryIndex(everything);
    }
    return this.stories;
  }

  /**
   * The address of the picture a publisher gave with a story this page holds (by the story's id), or null. Only for
   * what is held: a picture is never fetched for an address someone merely asks about.
   */
  async pictureOf(id: string): Promise<string | null> {
    await this.sync();
    if (!this.pictures) {
      this.pictures = new Map();
      for (const article of this.storyIndex().articles) if (article.image) this.pictures.set(articleId(article.url), article.image);
    }
    return this.pictures.get(id) ?? null;
  }

  // ---------------------------------------------------------------- the AI's scores

  /** Is the AI being asked for scores at the moment (so a page with reports still to score is worth asking for again)? */
  scoringAvailable(): boolean {
    return this.deps.aiConfigured() && (this.aiRetryAt === null || this.time() >= this.aiRetryAt);
  }

  /** How many reports are waiting their turn. */
  waiting(): number {
    return this.wanted.size;
  }

  /**
   * Asks the AI to score the next few reports that are waiting; returns how many scores came back. Called in the
   * background (the worker), never while a reader waits. It asks at most once every AI_SECONDS_BETWEEN_CALLS and
   * AI_CALLS_PER_HOUR times an hour -- the same AI writes the fact-checks -- and backs off when the AI refuses. So a
   * page of new headlines takes a few minutes to be scored in full; what has been scored is kept.
   */
  async scoreDue(limit: number = AI_BATCH): Promise<number> {
    if (this.asking) return 0;   // one request at a time, whoever asks
    this.asking = true;
    try {
      return await this.scoreNext(limit);
    } finally {
      this.asking = false;
    }
  }

  private async scoreNext(limit: number): Promise<number> {
    if (!this.deps.aiConfigured()) return 0;
    const now = this.time();
    if (this.aiRetryAt !== null && now < this.aiRetryAt) return 0;
    this.aiCalls = this.aiCalls.filter((moment) => now - moment < 3_600_000);
    if (this.aiCalls.length >= AI_CALLS_PER_HOUR) return 0;
    if (this.aiCalls.length && now - this.aiCalls[this.aiCalls.length - 1] < AI_SECONDS_BETWEEN_CALLS * 1000) return 0;
    await this.sync();
    if (this.wanted.size === 0) await this.refill();
    if (this.wanted.size === 0) return 0;

    const batch = [...this.wanted.entries()].slice(0, limit);
    for (const [id] of batch) this.wanted.delete(id);
    this.aiCalls.push(now);
    let reply: string;
    try {
      reply = await this.deps.askAi(SYSTEM, requestFor(batch.map(([, waiting]) => waiting.report)));
    } catch (error) {
      const wait = error instanceof ProviderRefused ? AI_WAIT_AFTER_REFUSAL_SECONDS : error instanceof ProviderBusy ? AI_WAIT_WHEN_BUSY_SECONDS : AI_WAIT_OTHERWISE_SECONDS;
      this.aiRetryAt = this.time() + wait * 1000;
      for (const [id, waiting] of batch) if (!this.wanted.has(id)) this.wanted.set(id, waiting);   // still wanted, once the AI is answering again
      return 0;
    }
    const found = readReply(reply, new Set(batch.map(([id]) => id)));
    const moment = this.deps.now().toISOString();
    const scored: Record<string, Score> = {};
    for (const [id, waiting] of batch) {
      const given = found.get(id);
      if (given) scored[id] = { ...given, basis: waiting.basis, scoredAt: moment };
      // an answer that left it out, or could not be read: asked once more, then left for a while
      else if (waiting.tries >= 1) this.leftAlone.set(id, this.time() + RESCORE_AFTER_SECONDS * 1000);
      else if (!this.wanted.has(id)) this.wanted.set(id, { ...waiting, tries: waiting.tries + 1 });
    }
    if (found.size) {
      const oldest = new Date(this.time() - SCORES_KEPT_SECONDS * 1000).toISOString();
      const expired = Object.keys(this.kept.scores).filter((id) => this.kept.scores[id].scoredAt < oldest && !(id in scored));
      const version = await this.deps.store.saveScores(scored, expired);
      Object.assign(this.kept.scores, scored);
      for (const id of expired) delete this.kept.scores[id];
      this.kept.version = version;
      this.pages.clear();   // the pages now have scores to show
    }
    return found.size;
  }

  /**
   * Finds the reports that need a score on the topics people read lately. A page being drawn queues its own reports;
   * this is for when the pages are drawn by another process than the one doing the scoring.
   */
  private async refill(): Promise<void> {
    const now = this.time();
    if (now - this.lastRefillAt < REFILL_EVERY_SECONDS * 1000) return;
    this.lastRefillAt = now;
    this.pages.clear();
    for (const [topic, at] of Object.entries({ ...this.kept.asked })) {
      if (this.fresh(at, ASKED_WINDOW_SECONDS)) await this.page(topic, null, { fetch: false });
    }
  }

  // ---------------------------------------------------------------- the page

  /** An article as the page shows it, with its Reliability -- and, if it has no current score, queued for one. */
  private shown(article: Article, stories: StoryIndex): ShownArticle {
    const id = articleId(article.url);
    const lean = leanOf(article.sourceUrl || "", article.url);
    const domain = domainOf(article.sourceUrl || "") || domainOf(article.url);
    const description = article.description || "";
    const also = stories.alsoReported(article);
    const scored = this.kept.scores[id] ?? null;
    if (!isOpinion(article)) {
      const basis = basisOf(also);
      const stale = scored !== null && scored.basis !== basis && !this.fresh(scored.scoredAt, RESCORE_AFTER_SECONDS);
      if ((scored === null || stale) && !this.wanted.has(id) && this.wanted.size < MAX_WAITING && this.time() >= (this.leftAlone.get(id) ?? 0)) {
        this.wanted.set(id, { report: forTheAi(id, article, also), basis, tries: 0 });
      }
    }
    return {
      id,
      title: article.title,
      url: article.url,
      publishedAt: article.publishedAt || "",
      description: cut(description, MAX_DESCRIPTION),
      summary: cut(description, MAX_SUMMARY),
      source: article.sourceName || domain,
      domain,
      lean,
      leanLabel: lean ? LEAN_LABELS[lean] : null,
      picture: Boolean(article.image),
      reliability: describe(article, also, scored),
    };
  }

  /** What a source holds, newest first, each article with its turn (`each` to a turn). */
  private turns(articles: readonly Article[], each: number): Turned[] {
    return [...articles].sort(newestFirst).map((article, index) => ({ article, turn: Math.floor(index / each) }));
  }

  /**
   * The articles, each in the column of its outlet (or apart, if the outlet is not rated): turn by turn, the newest
   * first within a turn, as many screenfuls as were asked for. `older`: more is held than is shown.
   */
  private columns(articles: readonly Turned[], stories: StoryIndex, screens: number): { columns: Record<Column, ShownArticle[]>; unrated: ShownArticle[]; older: boolean } {
    const seen = new Set<string>();
    const columns: Record<Column, ShownArticle[]> = { left: [], center: [], right: [] };
    const unrated: ShownArticle[] = [];
    let older = false;
    for (const { article } of [...articles].sort((a, b) => a.turn - b.turn || newestFirst(a.article, b.article))) {
      if (seen.has(article.url)) continue;
      seen.add(article.url);
      const lean = leanOf(article.sourceUrl || "", article.url);
      const target = lean ? columns[COLUMN_OF[lean]] : unrated;
      if (target.length < (lean ? ARTICLES_PER_COLUMN : MAX_UNRATED) * screens) target.push(this.shown(article, stories));
      else older = true;
    }
    return { columns, unrated, older };
  }

  /**
   * `scoring`: reports on the page are still waiting for their score AND the AI is answering, so the page is worth
   * asking for again shortly. Said afresh each time a page is given out: it depends on the AI at that moment.
   */
  private withScoring(page: NewsPage): NewsPage {
    const shown = [...COLUMNS.flatMap((column) => page.columns[column]), ...page.unrated];
    return { ...page, scoring: this.scoringAvailable() && shown.some((article) => article.reliability.pending) };
  }

  private pageOf(topic: string, found: { columns: Record<Column, ShownArticle[]>; unrated: ShownArticle[]; older: boolean }, updatedAt: string | null, notice: string | null, query = ""): NewsPage {
    return this.withScoring({ topic, topics: TOPICS.map(({ id, label, emoji }) => ({ id, label, emoji })), query, ...found, updatedAt, notice, scoring: false });
  }

  /**
   * Everything held, on every topic, whose headline, summary or outlet has every word asked for. It reads what is
   * already held: a search never costs a request to anyone.
   */
  private search(topic: string, query: string, screens: number): NewsPage {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const stories = this.storyIndex();
    const found = stories.articles.filter((article) => {
      const text = `${article.title} ${article.description || ""} ${article.sourceName || ""}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    const fetched = Object.values(this.kept.sources).map((entry) => entry.fetchedAt).sort();
    // (what matches is simply newest first: there are no turns to take among the answers to a search)
    return this.pageOf(topic, this.columns(found.map((article) => ({ article, turn: 0 })), stories, screens), fetched[fetched.length - 1] ?? null, found.length ? null : `No headlines match “${query}”.`, query);
  }

  /**
   * The page for a topic (the top stories when the topic is not one of the page's), or for a search across every topic.
   * `fetch: false` draws only from what is kept. `more`: how many screenfuls beyond the first (older headlines).
   */
  async page(topicId?: string | null, query?: string | null, options: { fetch?: boolean; more?: number } = {}): Promise<NewsPage> {
    const fetch = options.fetch ?? true;
    const screens = 1 + Math.min(Math.max(Math.floor(Number(options.more) || 0), 0), MAX_MORE);
    await this.sync();
    const topic = TOPICS.find((candidate) => candidate.id === topicId) ?? TOPICS.find((candidate) => candidate.id === DEFAULT_TOPIC)!;
    if (fetch) await this.noteAsked(topic.id);

    const gathered: Turned[] = [];
    const fetchedAt: string[] = [];
    let anyFresh = false;
    for (const category of topic.categories) {
      const { entry, fresh } = await this.category(category, fetch);
      anyFresh = anyFresh || fresh;
      if (entry) {
        fetchedAt.push(entry.fetchedAt);
        gathered.push(...this.turns(entry.articles, ARTICLES_PER_CATEGORY));
      }
    }
    const outlets = this.deps.feedsEnabled() ? feedsFor(topic.id) : [];
    if (fetch) await this.refreshFeeds(outlets.map((outlet) => outlet.address));
    for (const outlet of outlets) {
      const entry = this.kept.sources[outlet.address];
      if (!entry) continue;
      anyFresh = anyFresh || this.fresh(entry.fetchedAt, FEED_REFRESH_SECONDS);
      fetchedAt.push(entry.fetchedAt);
      gathered.push(...this.turns(entry.articles, ARTICLES_PER_FEED).map(({ article, turn }) => ({ article: { ...article, sourceName: outlet.name, sourceUrl: `https://${outlet.domain}` }, turn })));
    }

    const words = (query ?? "").split(/\s+/).filter(Boolean).join(" ").slice(0, MAX_QUERY);
    if (words) return this.search(topic.id, words, screens);
    const drawn = `${topic.id} ${screens}`;
    const kept = this.pages.get(drawn);
    if (kept && kept.fresh === anyFresh) return this.withScoring(kept.page);
    const notice = gathered.length === 0 ? UNAVAILABLE : anyFresh ? null : SHOWING_EARLIER;
    const page = this.pageOf(topic.id, this.columns(gathered, this.storyIndex(), screens), [...fetchedAt].sort().pop() ?? null, notice);
    this.pages.set(drawn, { fresh: anyFresh, page });
    return page;
  }

  /** Remembers (now and then) that a topic is being read, so its reports are scored whichever process draws the page. */
  private async noteAsked(topic: string): Promise<void> {
    const now = this.time();
    if (now - (this.askedSavedAt.get(topic) ?? 0) < SAVE_ASKED_EVERY_SECONDS * 1000) return;
    this.askedSavedAt.set(topic, now);
    const asked = { ...this.kept.asked, [topic]: this.deps.now().toISOString() };
    this.kept.asked = asked;
    await this.deps.store.saveAsked(asked);
    this.kept.asked = { ...this.kept.asked, [topic]: asked[topic] };
  }

  /**
   * One story, by its id, from everything held (every topic, every outlet), as a page shows it, with its Reliability;
   * null when nothing held has it (older than KEEP_DAYS, or never here). Since 22 October 2026 a story is opened from
   * Home's feed, on a page of its own (app/news/[id]/page.tsx): the News page is gone.
   */
  async article(id: string): Promise<ShownArticle | null> {
    await this.sync();
    const stories = this.storyIndex();
    const found = stories.articles.find((article) => articleId(article.url) === id);
    return found ? this.shown(found, stories) : null;
  }

  /**
   * A few of the top stories, for Home's feed: the newest of each column in turn (Left, Unbiased, Right, then each
   * one's next), so no side fills the list. Each carries its Reliability exactly as its own page shows it -- the same
   * score, or none yet -- and its id, so Home can open it. `fetch: false` (the default here) never makes a reader of
   * Home wait for a newsroom: it shows what was last fetched.
   */
  async headlines(limit: number = HOME_HEADLINES, options: { fetch?: boolean } = {}): Promise<{ headlines: Headline[]; scoring: boolean }> {
    const page = await this.page(null, null, { fetch: options.fetch ?? false });
    const columns = COLUMNS.map((column) => page.columns[column]);
    const chosen: ShownArticle[] = [];
    for (let rank = 0; rank < Math.max(0, ...columns.map((column) => column.length)); rank += 1) {
      for (const column of columns) if (rank < column.length && chosen.length < limit) chosen.push(column[rank]);
    }
    return {
      headlines: chosen.map((article) => ({
        id: article.id,
        title: article.title,
        source: article.source,
        leanLabel: article.leanLabel,
        picture: article.picture,
        description: article.description,
        publishedAt: article.publishedAt,
        reliability: { score: article.reliability.score, label: article.reliability.label, band: article.reliability.band, pending: article.reliability.pending, blindspot: article.reliability.blindspot },
      })),
      scoring: page.scoring,
    };
  }
}
