// Help for someone who may be thinking of suicide or of hurting themselves (the owner, 13 November 2026, from the review
// of the app: "Crisis help lines: 988 when someone searches for or writes about suicide or self-harm", as Instagram,
// TikTok and X do). Words a person would use of themselves, in English and Spanish, found in a search or in what they are
// writing; never the news's own uses ("suicide bombing", "suicide attack"). Nothing is kept or sent anywhere: the card
// is shown, and that is all (components/safety/crisis-help.tsx).

/** What a person in trouble might write or search for. */
const PHRASES = [
  /\bsuicid(?:e|al|io|arme|arse)\b/i,
  /\bkill(?:ing)? myself\b/i,
  /\bend(?:ing)? (?:my|it all|my own) life\b/i,
  /\bend it all\b/i,
  /\bwant(?:s|ed)? to die\b/i,
  /\bself[- ]?harm(?:ing)?\b/i,
  /\b(?:hurt|cut|cutting|hurting) myself\b/i,
  /\bno reason to live\b/i,
  /\bquiero morir(?:me)?\b/i,
  /\bmatarme\b/i,
  /\bautolesi(?:ón|on|ones)\b/i,
  /\bhacerme daño\b/i,
];
/** The news's own uses of the word, which are not about the person writing. */
const NOT_ABOUT_THEM = /\bsuicide (?:bomb(?:er|ers|ing|ings)?|attack(?:s|er|ers)?|vest|drone|mission|squeeze|doors?)\b/gi;

/** Whether a search or a piece of writing may be from someone thinking of suicide or of hurting themselves. */
export function mayNeedHelp(text: string): boolean {
  const said = text.replace(NOT_ABOUT_THEM, " ");
  return PHRASES.some((phrase) => phrase.test(said));
}

/** The line, as it is called and reached in the United States, and where to find one elsewhere. */
export const CRISIS_LINE = { name: "988 Suicide & Crisis Lifeline", call: "988", text: "988", web: "https://988lifeline.org/" } as const;
export const HELPLINES_ELSEWHERE = "https://findahelpline.com/";
