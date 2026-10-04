// Debate: arguments by topic. Within a topic, a post is placed by the evidence behind its claims -- not by how many
// people liked it or replied to it.
import type { Metadata } from "next";
import Link from "next/link";

import { FollowButton } from "@/components/follow-button";
import { PostList } from "@/components/post-card";
import { db } from "@/lib/db";
import { plural } from "@/lib/format";
import { debatePosts, PAGE_SIZE } from "@/lib/posts/queries";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Debate" };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function DebatePage({ searchParams }: PageProps<"/debate">) {
  const query = await searchParams;
  const slug = one(query.topic);
  const page = Math.max(0, Number(one(query.page)) || 0);
  const viewer = await getViewer();
  const now = new Date();

  const [topics, topic] = await Promise.all([
    db.topic.findMany({ orderBy: { name: "asc" }, select: { id: true, slug: true, name: true, _count: { select: { posts: { where: { parentId: null, removedAt: null } } } } } }),
    slug ? db.topic.findUnique({ where: { slug }, select: { id: true, slug: true, name: true, description: true } }) : null,
  ]);
  const found = await debatePosts({ topicId: topic?.id ?? null, page });
  const posts = found.slice(0, PAGE_SIZE);
  const following = viewer && topic ? Boolean(await db.follow.findFirst({ where: { followerId: viewer.id, topicId: topic.id }, select: { id: true } })) : false;
  const href = (toPage: number) => `/debate?${topic ? `topic=${topic.slug}&` : ""}page=${toPage}`;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_16rem]">
      <div className="min-w-0 max-w-3xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="kicker">Debate</p>
            <h1 className="headline text-3xl">{topic ? topic.name : "The best-evidenced arguments"}</h1>
          </div>
          <div className="flex gap-2">
            {topic ? <FollowButton kind="topic" id={topic.id} following={following} returnTo={`/debate?topic=${topic.slug}`} what={`the topic ${topic.name}`} /> : null}
            <Link href="/new?type=DEBATE" className="button button-small button-primary" data-acts>Start a debate</Link>
          </div>
        </div>
        {topic?.description ? <p className="mt-2 text-ink-soft">{topic.description}</p> : null}
        {slug && !topic ? <p className="mt-2 text-ink-soft">There is no topic by that name yet. Showing every topic instead.</p> : null}
        <p className="hint mt-2">
          Ordered by the evidence behind each post&apos;s claims, strongest first. Likes and replies do not count.{" "}
          <Link href="/how-it-works#ranking" className="link">How ranking works</Link>
        </p>
        <div className="mt-4">
          <PostList
            posts={posts}
            now={now}
            empty={topic ? "No one has argued this topic yet." : "No debate post has enough evidence behind its claims yet. Choose a topic to see everything said about it."}
          />
        </div>
        {page > 0 || found.length > PAGE_SIZE ? (
          <nav aria-label="Pages" className="mt-6 flex justify-between">
            {page > 0 ? <Link href={href(page - 1)} className="button">Back</Link> : <span />}
            {found.length > PAGE_SIZE ? <Link href={href(page + 1)} className="button">More</Link> : <span />}
          </nav>
        ) : null}
      </div>

      <aside aria-labelledby="topics-title">
        <h2 id="topics-title" className="kicker">Topics</h2>
        {topics.length ? (
          <ul className="mt-2 space-y-1">
            {topic ? (
              <li>
                <Link href="/debate" className="block rounded-md px-3 py-2 hover:bg-surface">All topics</Link>
              </li>
            ) : null}
            {topics.map((item) => (
              <li key={item.id}>
                <Link href={`/debate?topic=${item.slug}`} className="flex items-baseline justify-between gap-2 rounded-md px-3 py-2 hover:bg-surface" aria-current={item.id === topic?.id ? "page" : undefined}>
                  <span className={item.id === topic?.id ? "font-bold" : ""}>{item.name}</span>
                  <span className="text-xs text-ink-soft">{plural(item._count.posts, "post")}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">No topics yet. The first debate post on a topic creates it.</p>
        )}
      </aside>
    </div>
  );
}
