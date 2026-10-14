// The News page's topics: what the tab says (with its emoji), and the GNews categories it is made of. An outlet's feed
// for a topic is found by the topic's id (feeds.ts). In a file of their own, with nothing of the server's in it, so
// that the parts of the site that run in the browser can show them too (the choice of topics while setting up and in
// Settings, the tabs of the News page).

export type NewsTopic = { id: string; label: string; emoji: string; categories: readonly string[] };

export const TOPICS: readonly NewsTopic[] = [
  { id: "top", label: "Top stories", emoji: "📰", categories: ["general", "nation", "world"] },
  { id: "us", label: "U.S.", emoji: "🗽", categories: ["nation"] },   // (not the flag: Windows draws a flag as two letters)
  { id: "world", label: "World", emoji: "🌍", categories: ["world"] },
  { id: "business", label: "Business", emoji: "💼", categories: ["business"] },
  { id: "technology", label: "Technology", emoji: "💻", categories: ["technology"] },
  { id: "science", label: "Science", emoji: "🔬", categories: ["science"] },
  { id: "health", label: "Health", emoji: "🩺", categories: ["health"] },
  { id: "sports", label: "Sports", emoji: "⚽", categories: ["sports"] },
  { id: "entertainment", label: "Entertainment", emoji: "🎬", categories: ["entertainment"] },
];

export const DEFAULT_TOPIC = "top";

/** The topics a person can choose to see first: all of them but the front page, which everyone has. */
export const CHOOSABLE_TOPICS: readonly NewsTopic[] = TOPICS.filter((topic) => topic.id !== DEFAULT_TOPIC);

/** The topics in the order a person sees them: the front page, then the ones they chose, then the rest. */
export function topicsInOrder<T extends { id: string }>(topics: readonly T[], chosen: readonly string[]): T[] {
  const rank = (topic: T) => (topic.id === DEFAULT_TOPIC ? -1 : chosen.includes(topic.id) ? chosen.indexOf(topic.id) : chosen.length + topics.indexOf(topic));
  return [...topics].sort((a, b) => rank(a) - rank(b));
}
