// Where a post comes from, said plainly wherever it is shown (the owner, 22 October 2026: "since your platform combines
// news and social media, distinguish verified reporting from unverified eyewitness submissions. Give users tools to
// report misinformation, add location and time context, and identify AI-generated or edited media when possible").
// Who reported it: a reporter whose account was confirmed (lib/accounts/verified.ts), or an eyewitness whose was not. Whether its
// pictures or videos were made or changed with AI. Whether a moderator added context to it. (The newsrooms' stories
// say they are a newsroom's, components/news/story-card.tsx; edited pictures say "Edited" already.)
import { asProvenance } from "@/lib/media/credentials";

/**
 * Whether a post's pictures or videos were made or changed with AI: as its author (or a moderator) said, or as a
 * file's own Content Credentials say, where their signature holds (lib/media/credentials.ts).
 */
export function madeWithAi(post: { aiMade?: boolean | null; media?: readonly { provenance?: unknown }[] }): boolean {
  if (post.aiMade) return true;
  return (post.media ?? []).some((file) => {
    const read = asProvenance(file.provenance);
    return read !== null && read.state !== "invalid" && (read.source === "ai" || read.source === "partly-ai");
  });
}

/** What the label says about who reported it, and what it says when asked (its title). */
export function reporterLabel(verifiedAs: string | null | undefined): { verified: boolean; words: string; why: string } {
  return verifiedAs
    ? { verified: true, words: "Verified reporter", why: `Prosophic confirmed this account: ${verifiedAs}.` }
    : { verified: false, words: "Unverified eyewitness", why: "Prosophic has not confirmed who runs this account. What it says is rated on the evidence attached to it." };
}
