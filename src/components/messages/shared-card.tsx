// Something shared in a message: a news article (the publisher's headline, with the way to their site) or a post here.
import Link from "next/link";

export type SharedArticle = { url: string; title: string; source: string | null };
export type SharedPost = { id: string; title: string; by: string | null };

/** A web address goes into a link only if it is one. */
const outward = (url: string) => (/^https?:\/\//i.test(url) ? url : null);

export function SharedCard({ article, post }: { article: SharedArticle | null; post: SharedPost | null }) {
  if (article) {
    const href = outward(article.url);
    return (
      <div className="rounded-lg border border-rule bg-raised p-3 text-ink">
        <p className="kicker">Newsroom report{article.source ? ` · ${article.source}` : ""}</p>
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className="headline mt-1 block text-base hover:underline">{article.title}</a>
        ) : (
          <p className="headline mt-1 text-base">{article.title}</p>
        )}
        {href ? <p className="mt-1 text-xs text-ink-soft">Opens at the publisher: {new URL(href).hostname.replace(/^www\./, "")}</p> : null}
      </div>
    );
  }
  if (post) {
    return (
      <div className="rounded-lg border border-rule bg-raised p-3 text-ink">
        <p className="kicker">A post on Prosophic{post.by ? ` · @${post.by}` : ""}</p>
        <Link href={`/post/${post.id}`} className="headline mt-1 block text-base hover:underline">{post.title}</Link>
      </div>
    );
  }
  return null;
}
