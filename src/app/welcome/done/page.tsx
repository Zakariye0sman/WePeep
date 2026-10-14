// The end of setting up: what was set, where to change it, and where to start.
import type { Metadata } from "next";
import Link from "next/link";

import { settingUp } from "@/app/welcome/guard";
import { Avatar } from "@/components/avatar";
import { Logo } from "@/components/logo";
import { db } from "@/lib/db";
import { newsTopicsOf } from "@/lib/interests";
import { MESSAGES_FROM_LABEL } from "@/lib/messages";
import { TOPICS } from "@/lib/news/topics";
import { finishOnboarding } from "@/lib/onboarding";

export const metadata: Metadata = { title: "You're all set" };

export default async function WelcomeDonePage({ searchParams }: PageProps<"/welcome/done">) {
  const { userId, username, displayName, next } = await settingUp((await searchParams).next);
  await finishOnboarding(userId);   // (already done by the last step; this covers arriving here another way)
  const [me, topics] = await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      // (following: people and places; the news topics are listed on their own)
      select: { avatarId: true, bio: true, messagesFrom: true, homeLocation: { select: { name: true, slug: true } }, _count: { select: { following: { where: { topicId: null } } } } },
    }),
    newsTopicsOf(userId),
  ]);
  const follows = me?._count.following ?? 0;
  const topicWords = TOPICS.filter((topic) => topics.includes(topic.id)).map((topic) => `${topic.emoji} ${topic.label}`).join("  ");

  return (
    <section className="rise-in max-w-xl" aria-labelledby="done-title">
      <Link href="/" aria-label="Prosophic, home" className="mb-6 inline-block">
        <span className="sway block"><Logo large className="sprout h-24 w-24" /></span>
      </Link>
      <p className="kicker">Setup complete</p>
      <h1 id="done-title" className="headline text-3xl">You&apos;re all set, {displayName || `@${username}`}.</h1>

      <dl className="card mt-6 divide-y divide-rule">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4">
          <dt className="text-ink-soft">Your picture</dt>
          <dd>{me?.avatarId ? <Avatar person={{ avatarId: me.avatarId, username, displayName }} size={40} /> : "Not chosen"}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-2 p-4">
          <dt className="text-ink-soft">News topics</dt>
          <dd>{topicWords || "Not chosen"}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-2 p-4">
          <dt className="text-ink-soft">Your place</dt>
          <dd>{me?.homeLocation ? <Link href={`/discover/${me.homeLocation.slug}`} className="link">{me.homeLocation.name}</Link> : "Not chosen"}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-2 p-4">
          <dt className="text-ink-soft">Messages from</dt>
          <dd>{MESSAGES_FROM_LABEL[me?.messagesFrom ?? "EVERYONE"]}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-2 p-4">
          <dt className="text-ink-soft">Following</dt>
          <dd>{follows === 0 ? "Nothing yet" : `${follows} ${follows === 1 ? "thing" : "things"}`}</dd>
        </div>
      </dl>
      <p className="hint mt-2">
        Change any of this at any time in <Link href="/settings" className="link">Settings</Link>.
      </p>

      <h2 className="mt-8 font-semibold">Where to start</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Link href={next} className="button button-primary">{next === "/" ? "Go to Home" : "Carry on where you were"}</Link>
        <Link href="/new" className="button">Post your first report</Link>
        <Link href="/news" className="button">Read today&apos;s news</Link>
        <Link href="/discover" className="button">Browse places</Link>
      </div>
    </section>
  );
}
