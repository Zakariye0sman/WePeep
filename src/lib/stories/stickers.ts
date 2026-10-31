// What can be put on a story besides its picture and words (the owner's spec, 29 October 2026: "Polls and Q&A stickers
// in stories"): a poll, a question and two answers, each viewer choosing one (counted, never shown as whose: they see
// how it stands once they have chosen, its author all along); or a question for viewers to answer, each answer coming
// to its author as a private message. One of the two to a story. Shared by the screens and the server.

export const POLL_QUESTION_MAX = 80;
export const POLL_OPTION_MAX = 25;
export const QUESTION_MAX = 80;
export const ANSWER_MAX = 300;

export type StoryPoll = { question: string; options: [string, string] };

const clean = (text: unknown, max: number): string => (typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** A poll as sent or stored: a question and two different answers. Null when it is not one. */
export function readPoll(raw: unknown): StoryPoll | null {
  if (!raw || typeof raw !== "object") return null;
  const { question, options } = raw as Record<string, unknown>;
  const asked = clean(question, POLL_QUESTION_MAX);
  if (!asked || !Array.isArray(options) || options.length !== 2) return null;
  const [one, other] = options.map((option) => clean(option, POLL_OPTION_MAX));
  if (!one || !other || one.toLowerCase() === other.toLowerCase()) return null;
  return { question: asked, options: [one, other] };
}

/** A question as sent: its words, or null. */
export function readQuestion(raw: unknown): string | null {
  return clean(raw, QUESTION_MAX) || null;
}

/** How a poll stands, as whole percentages of those who chose (none chosen yet: both 0). */
export function pollShares(counts: readonly number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return counts.map(() => 0);
  const first = Math.round((100 * counts[0]) / total);
  return [first, 100 - first];
}

/** An answer to a story's question, as the message its author receives says it. */
export function answerWords(question: string, answer: string): string {
  return `Answered your question "${question}": ${answer}`;
}
