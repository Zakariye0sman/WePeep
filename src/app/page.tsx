// Home: the feeds. Which posts appear, and in what order, is decided by evidence and time (lib/ranking.ts) -- each tab
// says in one line how it is ordered.
import Link from "next/link";

import { setHomePlaceAction } from "@/app/actions";
import { PostList } from "@/components/post-card";
import { db } from "@/lib/db";
import { feed, FEED_TABS, type FeedTab } from "@/lib/posts/queries";
import { getViewer } from "@/lib/session";

export const dynamic = "force-dynamic";

const TABS: Record<FeedTab, { label: string; how: string }> = {
  breaking: { label: "Breaking", how: "The newest reports. A report fades as it ages; among reports of the same age, the better evidenced one is higher." },
  local: { label: "Local", how: "Reports from your place, recent first, better evidenced above worse." },
  corroborated: { label: "Most corroborated", how: "Posts whose claims have the strongest independent evidence, strongest first. Likes and replies do not count." },
  debate: { label: "Debate", how: "Arguments, ordered by the evidence behind their claims. Likes and replies do not count." },
  following: { label: "Following", how: "Everything from the people, places and topics you follow, newest first." },
};

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const query = await searchParams;
  const asked = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  const tab: FeedTab = FEED_TABS.includes(asked as FeedTab) ? (asked as FeedTab) : "breaking";
  const page = Math.max(0, Number(Array.isArray(query.page) ? query.page[0] : query.page) || 0);
  const viewer = await getViewer();
  const now = new Date();

  const home = viewer && tab === "local" ? await db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { id: true, slug: true, name: true } } } }) : null;
  const place = home?.homeLocation ?? null;
  const result = await feed({ tab, viewerId: viewer?.id, placeId: place?.id, page, now });
  const href = (to: FeedTab, toPage = 0) => `/?tab=${to}${toPage ? `&page=${toPage}` : ""}`;

  return (
    <div className="max-w-3xl">
      <h1 className="sr-only">Prosophic</h1>
      <nav aria-label="Feeds" className="-mx-4 flex overflow-x-auto border-b border-rule px-4">
        {FEED_TABS.map((name) => (
          <Link key={name} href={href(name)} className="tab" aria-current={name === tab ? "page" : undefined}>
            {TABS[name].label}
          </Link>
        ))}
      </nav>
      <p className="hint mt-3">
        {TABS[tab].how}{" "}
        <Link href="/how-it-works#ranking" className="link">How ranking works</Link>
      </p>

      {tab === "local" && place ? (
        <p className="mt-3 text-sm">
          Showing <Link href={`/local/${place.slug}`} className="link">{place.name}</Link>. <Link href="/local" className="link">Other places</Link>
        </p>
      ) : null}

      <div className="mt-4">
        {result.empty === "sign-in" ? (
          <div className="card p-6">
            <p>{tab === "local" ? "Sign in to choose your place, or browse every place." : "Sign in to follow people, places and topics."}</p>
            <p className="mt-3 flex flex-wrap gap-3">
              <Link href={`/signin?callbackUrl=${encodeURIComponent(href(tab))}`} className="button button-primary">Sign in</Link>
              {tab === "local" ? <Link href="/local" className="button">Browse places</Link> : null}
            </p>
          </div>
        ) : result.empty === "no-place" ? (
          <form action={setHomePlaceAction} className="card p-6">
            <input type="hidden" name="returnTo" value={href("local")} />
            <label htmlFor="place" className="label">Which town, city or neighbourhood is yours?</label>
            <input id="place" name="place" required maxLength={80} className="field" autoComplete="address-level2" />
            <p className="hint mt-1">Only the name of the place is kept. Your position is never asked for here.</p>
            <p className="mt-3 flex flex-wrap gap-3">
              <button type="submit" className="button button-primary">Show my place</button>
              <Link href="/local" className="button">Browse places</Link>
            </p>
          </form>
        ) : result.empty === "nothing-followed" ? (
          <div className="card p-6 text-ink-soft">You are not following anyone yet. Follow a reporter from their profile, a place from its page, or a topic from Debate.</div>
        ) : (
          <PostList
            posts={result.posts}
            now={now}
            empty={
              tab === "breaking" ? (
                <>Nothing has been reported yet. <Link href="/new" className="link">Be the first to report</Link>.</>
              ) : tab === "corroborated" ? (
                "No post has enough independent evidence behind its claims yet."
              ) : tab === "debate" ? (
                <>No debate has started yet. <Link href="/new?type=DEBATE" className="link">Start one</Link>.</>
              ) : (
                "Nothing here yet."
              )
            }
          />
        )}
      </div>

      {page > 0 || result.hasMore ? (
        <nav aria-label="Pages" className="mt-6 flex justify-between">
          {page > 0 ? <Link href={href(tab, page - 1)} className="button">Newer</Link> : <span />}
          {result.hasMore ? <Link href={href(tab, page + 1)} className="button">More</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
