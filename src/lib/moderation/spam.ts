// Telling a flood from a person writing: the same words posted again and again, or sent to one person after another.
// (How MUCH anyone may do in a stretch of time is in lib/moderation/limits.ts. A post that breaks the rules is another matter:
// people flag it and a moderator decides, lib/moderation/index.ts. Nothing here reads what a post says about anything.)
import { db } from "@/lib/db";

/**
 * The same words may be posted this many times in the stretch of time below; once more is refused. A few words ("Thanks",
 * "Agreed") are said to several people by anyone, so short texts may repeat more often.
 */
export const SAME_POST_TIMES = 2;
export const SAME_SHORT_POST_TIMES = 6;
export const SHORT_POST = 30;
export const SAME_POST_MINUTES = 10;
/** The same message may go to this many different conversations in an hour. */
export const SAME_MESSAGE_CONVERSATIONS = 5;

/** What two texts have in common when they are the same but for spacing, capitals and the marks at their ends. */
export function sameWords(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").replace(/^[\s.!?,;:]+|[\s.!?,;:]+$/g, "").trim();
}

/**
 * Has this person just posted these same words, more than once? (A reply counts as a post: it is one.) A post that
 * carries a file is never "the same" as another: three clips of one event may well have one caption. So this is about
 * words alone, posted again and again.
 */
export async function postedAlready(authorId: string, post: { headline?: string | null; body: string; files: number }, now = new Date()): Promise<boolean> {
  if (post.files > 0) return false;
  const words = sameWords(`${post.headline ?? ""} ${post.body}`);
  if (!words) return false;
  const recent = await db.post.findMany({
    where: { authorId, createdAt: { gt: new Date(now.getTime() - SAME_POST_MINUTES * 60_000) }, media: { none: {} } },
    orderBy: { createdAt: "desc" },
    take: 60,
    select: { headline: true, body: true },
  });
  const same = recent.filter((earlier) => sameWords(`${earlier.headline ?? ""} ${earlier.body}`) === words).length;
  return same >= (words.length < SHORT_POST ? SAME_SHORT_POST_TIMES : SAME_POST_TIMES);
}

/**
 * Is this person sending the same message to one conversation after another? Words written to five conversations in
 * an hour are not sent to a sixth. (Something shared with no words of its own is not counted: sending one article to
 * several friends is what sharing is.)
 */
export async function sentToMany(senderId: string, body: string, conversationId: string | null, now = new Date()): Promise<boolean> {
  const words = sameWords(body);
  if (words.length < 12) return false;   // ("hello", "thanks": everyone sends those to everyone)
  const recent = await db.message.findMany({
    where: { senderId, createdAt: { gt: new Date(now.getTime() - 3_600_000) } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { body: true, conversationId: true },
  });
  const others = new Set(recent.filter((message) => message.conversationId !== conversationId && sameWords(message.body) === words).map((message) => message.conversationId));
  return others.size >= SAME_MESSAGE_CONVERSATIONS;
}
