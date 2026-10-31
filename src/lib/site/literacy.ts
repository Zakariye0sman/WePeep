// Media literacy tips (the owner's spec, 29 October 2026: "Occasional media literacy tips, like how to spot edited
// footage"). One a day, the same for everyone, once on Home's first page; a reader can dismiss them on their device.

export const LITERACY_TIPS = [
  { title: "Who was there?", words: "A report from someone on the scene is worth more than ten people repeating it. Look for \"Firsthand\" and \"On scene\"." },
  { title: "When was it filmed?", words: "Old footage is often posted as new. Check when it was recorded, not only when it was posted." },
  { title: "Look for what does not fit", words: "Shadows going two ways, signs in the wrong language or weather that does not match can show a picture is not what it claims." },
  { title: "Unverified is not false", words: "It means nobody has checked it yet. Breaking news is often unverified at first: wait for a second source before you share it." },
  { title: "How many sources, really?", words: "Ten posts that repeat one source are one source. Prosophic counts independent sources for this reason." },
  { title: "Edited does not mean fake", words: "Trimming or blurring a face is often done for good reasons. What matters is that the post says so, as posts here do." },
  { title: "Made with AI?", words: "Hands, teeth, text and backgrounds often give it away. Content Credentials, where a file has them, say how it was made." },
  { title: "Strong feelings are a reason to pause", words: "Posts built to make you angry spread fastest. Before you share, ask who gains if you believe it." },
] as const;

/** The day's tip. */
export function tipFor(date: Date): (typeof LITERACY_TIPS)[number] {
  const day = Math.floor(date.getTime() / 86_400_000);
  return LITERACY_TIPS[((day % LITERACY_TIPS.length) + LITERACY_TIPS.length) % LITERACY_TIPS.length];
}
