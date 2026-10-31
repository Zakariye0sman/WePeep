// A moment before posting (the owner's spec, 29 October 2026: "Rethink prompt: if a comment looks hurtful, show 'This
// might come across as hurtful. Want to edit it?'"; "Disagree respectfully prompts: 'Try explaining why you disagree'").
// A plain list, checked on the phone: nothing is sent or stored, it is only a question, and the person can post anyway.
// It is not moderation: it removes nothing, and it does not judge what a comment says.

const HURTFUL = ["idiot", "moron", "stupid", "loser", "pathetic", "shut up", "go die", "kill yourself", "scum", "trash", "disgusting", "retard", "worthless", "you people", "nobody asked", "liar"];
const BARE_DISAGREEMENT = /^(no|nope|wrong|false|fake|lies|nonsense|rubbish|not true|that's wrong|that is wrong|you're wrong|you are wrong|fake news)[.! ]*$/i;

export const RETHINK_WORDS = "This might come across as hurtful. Want to edit it?";
export const DISAGREE_WORDS = "Try explaining why you disagree: people are more likely to listen.";

/** What to ask before this is posted, if anything. */
export function rethinkFor(text: string): string | null {
  const said = text.toLowerCase();
  if (HURTFUL.some((word) => new RegExp(`(^|[^\\p{L}])${word}([^\\p{L}]|$)`, "u").test(said))) return RETHINK_WORDS;
  if (BARE_DISAGREEMENT.test(text.trim())) return DISAGREE_WORDS;
  return null;
}
