// Which other outlets are reporting the same story -- the evidence behind a news article's Reliability.
//
// A fresh news report cannot be checked against reference sources the way a post's claim can: the only evidence there
// is, on the day, is whether other newsrooms are independently reporting the same thing. So every headline held (from
// GNews and from the outlets' own feeds, on every topic) is compared with every other, and two are taken to be about
// the same story when the distinctive words of their headlines and summaries -- names, places, numbers; not the words
// every headline shares -- overlap enough, and they were published within a few days of each other.
//
// It is a comparison of words, so it can be wrong in both directions; that is why what it finds is never hidden inside
// a number: each matching report is listed, with its outlet and headline, for a reader to judge.
import { domainOf } from "@/lib/news/lean";
import type { Article } from "@/lib/news/types";

/** How alike two reports must be (0..1), found by reading real matches and misses. */
export const SAME_STORY = 0.34;
/** ...and at least this many of the shared words must be distinctive ones. */
const MIN_SHARED_DISTINCTIVE = 2;
const MAX_DAYS_APART = 3;
/** A word in the headline says more about what the story is than one in the summary. */
const TITLE_WEIGHT = 2.0;

const words = (list: string) => list.split(/\s+/).filter(Boolean);

/** Words too common to tell one text from another. */
const COMMON_WORDS = new Set(
  words(`about above after again against also because been before being between both cannot could does doing down during each
    from further have having here into just more most much only other over same should some such than that their them then
    there these they this those through under until very want were what when where which while will with would your
    why how who whom whose is are was can and the for are you not but all any can our out who use its has had was one two`),
);
/** Words nearly every headline has, which say nothing about WHICH story it is. */
const NEWS_WORDS = new Set(
  words(`says said say saying told tells report reports reported reporting news live watch video update updates latest breaking
    after amid over into from with about against before during under more most than that this what when where which while
    will would could should have been being were they their them there here just also back first last year years week
    weeks day days today new how why may his her him she he it's its your you're make makes made take takes get gets
    know things thing people time`),
);
/** Outlets that are one newsroom's family: a report from one does not corroborate a report from the other. */
const SAME_NEWSROOM: Record<string, string> = { "foxbusiness.com": "foxnews.com", "bbc.co.uk": "bbc.com", "abcnews.go.com": "abcnews.com" };
const WORD = /[a-z0-9][a-z0-9'’.,-]*[a-z0-9]|[a-z0-9]/g;

/** The outlet behind an article, as one name per newsroom (its address, or the article's own when it gives none). */
export function newsroomOf(article: Pick<Article, "url" | "sourceUrl">): string {
  const domain = domainOf(article.sourceUrl || "") || domainOf(article.url || "");
  const parts = domain.split(".");
  for (let size = parts.length; size > 1; size -= 1) {   // "edition.cnn.com" is CNN; a known pair of sister sites is one newsroom
    const candidate = parts.slice(-size).join(".");
    if (candidate in SAME_NEWSROOM) return SAME_NEWSROOM[candidate];
  }
  return parts.length > 2 && ["co", "com", "go"].includes(parts[parts.length - 2]) ? parts.slice(-3).join(".") : parts.slice(-2).join(".");
}

/**
 * The words of a headline or summary that could tell one story from another: lower-cased, numbers joined up ("4,000"
 * is "4000"), a possessive dropped, and the common words of English and of headlines left out.
 */
export function wordsOf(text: string): Set<string> {
  const found = new Set<string>();
  for (const raw of (text || "").toLowerCase().match(WORD) ?? []) {
    let word = raw.replace(/['’]s$/, "").replace(/['’]/g, "");
    word = word.replace(/(?<=\d)[.,](?=\d)/g, "").replace(/^[.,-]+|[.,-]+$/g, "");
    const digits = /^\d+$/.test(word);
    if (word.length < 3 && !digits) continue;
    if (COMMON_WORDS.has(word) || NEWS_WORDS.has(word) || (digits && word.length < 2)) continue;
    found.add(word);
  }
  return found;
}

function momentOf(article: Article): number | null {
  const time = Date.parse(article.publishedAt || "");
  return Number.isNaN(time) ? null : time;
}

/** Every article held, ready to be asked "who else is reporting this?". */
export class StoryIndex {
  readonly articles: Article[];
  private readonly position = new Map<string, number>();
  private readonly title: Set<string>[];
  private readonly body: Set<string>[];
  private readonly all: Set<string>[];
  private readonly newsroom: string[];
  private readonly moment: (number | null)[];
  private readonly holders = new Map<string, number[]>();
  private readonly rarity = new Map<string, number>();
  private readonly distinctive: number;
  private readonly weight: number[];

  constructor(articles: readonly Article[]) {
    const unique = new Map<string, Article>();
    for (const article of articles) if (!unique.has(article.url)) unique.set(article.url, article);
    this.articles = [...unique.values()];
    this.articles.forEach((article, index) => this.position.set(article.url, index));
    this.title = this.articles.map((article) => wordsOf(article.title));
    this.body = this.articles.map((article, index) => new Set([...wordsOf(article.description || "")].filter((word) => !this.title[index].has(word))));
    this.all = this.articles.map((_, index) => new Set([...this.title[index], ...this.body[index]]));
    this.newsroom = this.articles.map(newsroomOf);
    this.moment = this.articles.map(momentOf);
    this.all.forEach((held, index) => {
      for (const word of held) {
        const list = this.holders.get(word);
        if (list) list.push(index);
        else this.holders.set(word, [index]);
      }
    });
    const total = Math.max(this.articles.length, 1);
    // A word few articles have tells stories apart; one that many have (a president's name) tells little.
    for (const [word, indexes] of this.holders) this.rarity.set(word, Math.log(total / indexes.length));
    // Distinctive: held by at most a tenth of what is held -- but never fewer than eight articles, or the biggest story
    // of the day (which every newsroom is reporting) would have no distinctive words left when little is held.
    this.distinctive = Math.log(total / Math.min(Math.max(total * 0.1, 8), total));
    this.weight = this.articles.map((_, index) => {
      let sum = 0;
      for (const word of this.title[index]) sum += (this.rarity.get(word)! * TITLE_WEIGHT) ** 2;
      for (const word of this.body[index]) sum += this.rarity.get(word)! ** 2;
      return Math.sqrt(sum);
    });
  }

  private alike(a: number, b: number): number {
    const shared = [...this.all[a]].filter((word) => this.all[b].has(word));
    if (shared.filter((word) => this.rarity.get(word)! >= this.distinctive).length < MIN_SHARED_DISTINCTIVE) return 0;
    if (!this.weight[a] || !this.weight[b]) return 0;
    let dot = 0;
    for (const word of shared) {
      const rarity = this.rarity.get(word)!;
      dot += rarity * (this.title[a].has(word) ? TITLE_WEIGHT : 1) * (rarity * (this.title[b].has(word) ? TITLE_WEIGHT : 1));
    }
    return dot / (this.weight[a] * this.weight[b]);
  }

  /** The reports of the same story by OTHER newsrooms -- one per newsroom, the closest match first. */
  alsoReported(article: Pick<Article, "url">): Article[] {
    const index = this.position.get(article.url);
    if (index === undefined) return [];
    const candidates = new Set<number>();
    for (const word of this.all[index]) {
      if (this.rarity.get(word)! >= this.distinctive) for (const holder of this.holders.get(word)!) candidates.add(holder);
    }
    const best = new Map<string, { alike: number; other: number }>();
    for (const other of candidates) {
      const newsroom = this.newsroom[other];
      if (other === index || newsroom === this.newsroom[index]) continue;
      const mine = this.moment[index], theirs = this.moment[other];
      if (mine !== null && theirs !== null && Math.abs(mine - theirs) > MAX_DAYS_APART * 86_400_000) continue;
      const alike = this.alike(index, other);
      if (alike >= SAME_STORY && alike > (best.get(newsroom)?.alike ?? 0)) best.set(newsroom, { alike, other });
    }
    return [...best.values()].sort((a, b) => b.alike - a.alike || b.other - a.other).map(({ other }) => this.articles[other]);
  }
}
