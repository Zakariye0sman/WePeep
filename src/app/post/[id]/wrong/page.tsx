// "Something wrong?" (the owner, 13 November 2026, from the review of the app: "Four ways to say something's wrong:
// report, complaint, challenge a label, feedback. Give a post one 'Something wrong?' entry that routes it"). One line in a
// post's menu leads here, and here to the one place for what is wrong: a rule broken (a report), something false (a
// report that keeps it up, with its claims checked again), the post being about you (a complaint, with or without an
// account), your own work used (a copyright notice), its label (a challenge, on the post), or WePeep itself (feedback).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { db } from "@/lib/db";
import { excerpt } from "@/lib/site/format";
import { serverT } from "@/lib/site/i18n-server";

export const metadata: Metadata = { title: "Something wrong?", robots: { index: false } };
export const dynamic = "force-dynamic";

const ICON = "mt-0.5 h-5 w-5 shrink-0 text-ink-soft";
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export default async function SomethingWrongPage({ params }: PageProps<"/post/[id]/wrong">) {
  const { id } = await params;
  const t = await serverT();
  const post = await db.post.findUnique({ where: { id }, select: { id: true, headline: true, body: true, removedAt: true, status: true, asking: true } });
  if (!post || post.removedAt) notFound();
  // (a label someone decided can be challenged on the post: lib/posts/verification.ts)
  const decided = !post.asking && (post.status === "VERIFIED" || post.status === "DISPUTED" || post.status === "FALSE");
  const choices: { href: string; words: string; hint: string; icon: React.ReactNode; acts?: boolean }[] = [
    { href: `/post/${post.id}?report=1#report`, words: t("It breaks a rule"), hint: t("Threats, private details, naming a suspect, intimate images, child abuse, spam: what the community guidelines remove."), icon: <path d="M5 21V4h11l-1.5 4L16 12H5" />, acts: true },
    { href: `/post/${post.id}?report=1&kind=MISLEADING#report`, words: t("It is false or misleading"), hint: t("It stays up: its claims are checked again at once, and a moderator may add context to it."), icon: <><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.1" /></>, acts: true },
    { href: `/post/${post.id}/complaint`, words: t("It is about me"), hint: t("You are shown in it, it shares private things about you or says false things about you, or you want to reply. No account needed."), icon: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></> },
    { href: `/post/${post.id}/complaint?kind=COPYRIGHT`, words: t("It uses my work"), hint: t("A photo, video or writing you own, used without your permission: a copyright notice."), icon: <><circle cx="12" cy="12" r="9" /><path d="M14.5 9.5a3.5 3.5 0 1 0 0 5" /></> },
    ...(decided ? [{ href: `/post/${post.id}#context`, words: t("Its label is wrong"), hint: t("Challenge the label with what you know: a verifier who did not decide it looks again."), icon: <path d="M4 7h16M4 12h10M4 17h7M17 15l2 2 3-4" />, acts: true }] : []),
    { href: "/feedback", words: t("Something is wrong with WePeep itself"), hint: t("A fault, something missing, something you would change: it goes to the people who run WePeep."), icon: <><path d="M4 5h16v11H8l-4 4z" /><path d="M8 9h8M8 12h5" /></> },
  ];

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl">{t("Something wrong?")}</h1>
      <p className="mt-2">{t("About")} <Link href={`/post/${post.id}`} className="link">{post.headline || excerpt(post.body, 120)}</Link></p>
      <ul className="mt-6 divide-y divide-rule border-y border-rule" data-something-wrong>
        {choices.map((choice) => (
          <li key={choice.href}>
            <Link href={choice.href} className="flex min-h-14 items-start gap-3 py-3 hover:bg-surface" {...(choice.acts ? { "data-acts": "" } : {})}>
              <svg viewBox="0 0 24 24" className={ICON} aria-hidden="true" {...stroke}>{choice.icon}</svg>
              <span>
                <span className="block font-semibold">{choice.words}</span>
                <span className="block text-sm text-ink-soft">{choice.hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
