// The one News service of this process: real sources, the database, and the AI the site is configured with.
import { providerFromEnvironment } from "@/lib/factcheck/providers";
import { feedsEnabled, fetchFeed } from "@/lib/news/feeds";
import { fetchTopHeadlines, gnewsConfigured } from "@/lib/news/gnews";
import { NewsService } from "@/lib/news/service";
import { databaseNewsStore, type NewsStore } from "@/lib/news/store";

const holder = globalThis as unknown as { prosophicNews?: { service: NewsService; store: NewsStore } };

export function newsService(): NewsService {
  // One service for the life of the process. (In development, changing the data model reloads the store with a fresh
  // database connection; the service is then made again around it, so a running dev server keeps working.)
  if (holder.prosophicNews?.store !== databaseNewsStore) {
    holder.prosophicNews = {
      store: databaseNewsStore,
      service: new NewsService({
        store: databaseNewsStore,
        fetchCategory: (category) => fetchTopHeadlines(category),
        gnewsConfigured: () => gnewsConfigured(),
        fetchFeed,
        feedsEnabled: () => feedsEnabled(),
        // The same AI that writes the fact-checks (FACTCHECK_PROVIDER): Groq today, Anthropic once its key is set.
        askAi: async (system, message) => {
          const provider = providerFromEnvironment();
          if (!provider) throw new Error("no AI service is configured");
          return provider.complete({ system, user: message });
        },
        aiConfigured: () => providerFromEnvironment() !== null,
        now: () => new Date(),
        pause: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
      }),
    };
  }
  return holder.prosophicNews.service;
}
