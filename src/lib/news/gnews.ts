// A real call to GNews (gnews.io) for current headlines. The key is read only from GNEWS_API_KEY (never hardcoded,
// never logged), and a missing key or a failed call is an honest failure (NewsApiError) -- never a made-up headline.
//
// GNews's free plan allows 100 requests a day and 10 articles a request, so nothing calls this directly from a page:
// the service caches what it returns and counts the day's requests.
import type { Article } from "@/lib/news/types";

const TOP_HEADLINES_URL = "https://gnews.io/api/v4/top-headlines";
const TIMEOUT_MS = 15_000;
const MAX_ARTICLES_PER_REQUEST = 10;   // the free plan's ceiling
const USER_AGENT = "Prosophic/1.0 (+https://prosophic.com)";

/** What went wrong, for the service to decide what to tell a reader. */
export type NewsApiErrorKind = "quota" | "rate_limit" | "auth" | "not_configured" | "unreachable" | "other";

export class NewsApiError extends Error {
  constructor(
    message: string,
    public readonly kind: NewsApiErrorKind = "other",
  ) {
    super(message);
  }
}

export function gnewsConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.GNEWS_API_KEY);
}

// GNews answers 403 when the day's requests are used up, 429 for a burst, 401 for a bad key.
const KIND_OF_STATUS: Record<number, NewsApiErrorKind> = { 401: "auth", 403: "quota", 429: "rate_limit" };

/** What GNews sent, as headlines: only those with a title and a web address a reader could open. */
export function readGnews(data: unknown): Article[] {
  const articles = (data as { articles?: unknown } | null)?.articles;
  if (!Array.isArray(articles)) throw new NewsApiError("GNews returned an unreadable response");
  const found: Article[] = [];
  for (const article of articles as Record<string, unknown>[]) {
    const source = (article?.source ?? {}) as Record<string, unknown>;
    const title = String(article?.title ?? "").trim();
    const url = String(article?.url ?? "").trim();
    if (!title || !/^https?:\/\//i.test(url)) continue;
    const published = new Date(String(article?.publishedAt ?? ""));
    const image = String(article?.image ?? "").trim();
    found.push({
      title,
      description: String(article?.description ?? "").trim(),
      url,
      publishedAt: Number.isNaN(published.getTime()) ? "" : published.toISOString().replace(/\.\d{3}Z$/, "Z"),
      sourceName: String(source.name ?? "").trim(),
      sourceUrl: String(source.url ?? "").trim(),
      ...(/^https?:\/\//i.test(image) ? { image } : {}),
    });
  }
  return found;
}

/** The current top headlines in one of GNews's categories. Throws NewsApiError rather than returning a placeholder. */
export async function fetchTopHeadlines(category: string, env: NodeJS.ProcessEnv = process.env): Promise<Article[]> {
  const apiKey = env.GNEWS_API_KEY;
  if (!apiKey) throw new NewsApiError("GNEWS_API_KEY is not set on this server", "not_configured");
  const query = new URLSearchParams({ category, country: "us", lang: "en", max: String(MAX_ARTICLES_PER_REQUEST), apikey: apiKey });
  let response: Response;
  try {
    response = await fetch(`${TOP_HEADLINES_URL}?${query}`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new NewsApiError("could not reach GNews", "unreachable");   // (never the address: it carries the key)
  }
  if (!response.ok) throw new NewsApiError(`GNews request failed: HTTP ${response.status}`, KIND_OF_STATUS[response.status] ?? "other");
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new NewsApiError("GNews returned an unreadable response");
  }
  return readGnews(data);
}
