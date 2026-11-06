// Hashtags (the owner's list, 15 October 2026: "Hashtags"): "#flood" in a post or a reply leads to every post with it
// (/tag/flood). A tag is letters, numbers and underscores, 2 to 40 of them, in any alphabet, after a space or the start
// (so the "#" of a web address is not one); small letters and capitals are the same tag. Shared by the pages and the
// site's own searches, so nothing here reaches the database.

/** A hashtag where it stands in a text: what comes before it (kept), and the tag. */
export const TAG = /(^|[^\p{L}\p{N}_&/#])#([\p{L}\p{N}_]{2,40})(?![\p{L}\p{N}_])/gu;

/** The tag as it is kept and linked: small letters. */
export const normalTag = (tag: string) => tag.normalize("NFC").toLowerCase();

/** The hashtags in a text, each once, in the order they come (small letters). */
export function hashtagsIn(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(TAG)) {
    const tag = normalTag(match[2]);
    if (!/^\d+$/.test(tag) && !found.includes(tag)) found.push(tag);   // (a number alone, "#1", is not a tag)
  }
  return found;
}

/** Where a tag's posts are. */
export const tagHref = (tag: string) => `/tag/${encodeURIComponent(normalTag(tag))}`;

/** The tag an address asks for (/tag/<it>, and its feed), if it can be one: as `normalTag` keeps it. */
export function tagOfAddress(raw: string): string | null {
  let said: string;
  try {
    said = decodeURIComponent(raw);
  } catch {
    return null;   // (an address with a broken "%" in it is no tag)
  }
  const tag = normalTag(said.replace(/^#/, ""));
  return /^[\p{L}\p{N}_]{2,40}$/u.test(tag) && !/^\d+$/.test(tag) ? tag : null;
}
