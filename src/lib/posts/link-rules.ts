// Which link a post is shown with as a card (lib/posts/link-previews.ts): shared by the cards and the site, so nothing here
// reaches the database.

/** The end of a sentence is not part of the link written before it ("see https://example.org/report."). */
const TRAILING = /[)\]}.,;:!?'"’”]+$/;

/** The first link a post gives (one of its own links, then one in its words), not one to this site. Null: none. */
export function linkOf(post: { body: string; links?: readonly { url: string }[] | null }, ownHost?: string | null): string | null {
  const written = post.body.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  for (const raw of [...(post.links ?? []).map((link) => link.url), ...written]) {
    try {
      const url = new URL(raw.replace(TRAILING, ""));
      if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) continue;
      if (ownHost && url.host === ownHost) continue;
      return url.toString();
    } catch {
      /* not an address: the next one */
    }
  }
  return null;
}
