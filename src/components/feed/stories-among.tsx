// The newsrooms' stories among the posts of Home's Breaking (the owner, 22 October 2026): one after every STORY_EVERY
// posts, said plainly to be a newsroom's report (components/news/story-card.tsx). What was last fetched: Home never waits
// on a newsroom, and shows nothing rather than a stand-in. Each page has its own few, for Home itself (app/page.tsx) and
// for each page after it as the reader scrolls (app/feed-actions.tsx).
import { StoryCard } from "@/components/news/story-card";
import { newsService } from "@/lib/news";

/** On Breaking, a newsroom's story after every this many posts. */
export const STORY_EVERY = 3;

/** `posts`: how many posts the page has (with none, the stories alone, a screenful of them). */
export async function storiesAmong(tab: string, posts: number, page: number, now: Date) {
  const each = posts ? Math.ceil(posts / STORY_EVERY) : 6;
  const stories = tab === "breaking" ? (await newsService().headlines(each * (page + 1)).catch(() => ({ headlines: [] }))).headlines.slice(each * page) : [];
  // (where each goes: after which post, by its place in the page)
  const between = new Map(stories.map((story, at) => [Math.min(posts, (at + 1) * STORY_EVERY) - 1, { key: `story-${story.id}`, card: <StoryCard story={story} now={now} /> }]));
  return { stories, between };
}
