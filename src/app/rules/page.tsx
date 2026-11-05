// The rules: the whole of what can get a post removed, published in full.
import type { Metadata } from "next";
import Link from "next/link";

import { REMOVAL_LABEL, REMOVAL_REASONS, type RemovalReason } from "@/lib/moderation";

export const metadata: Metadata = { title: "Rules", description: "The four reasons a post is removed from WePeop, and what is never a reason." };

const MEANING: Record<RemovalReason, string> = {
  ILLEGAL_CONTENT: "Material that is against the law to publish, such as child sexual abuse material or content a court has ordered removed.",
  DOXXING: "Publishing a private person's home address, phone number, identity documents or similar details so that they can be found or harassed. Reporting what a public official did in their public role is not doxxing.",
  CREDIBLE_THREAT: "A statement that someone intends to hurt a person or a group, or that urges others to, where it could reasonably be acted on.",
  SPAM: "Advertising, scams, or the same thing posted over and over to flood a feed.",
};

export default function RulesPage() {
  return (
    <article className="max-w-3xl space-y-8">
      <header>
        <h1 className="headline text-4xl">Rules</h1>
        <p className="mt-3 text-lg text-ink-soft">This is the complete list of reasons a post can be removed. There are four. There is no fifth, and the software has no way to record one.</p>
      </header>

      <section aria-labelledby="removed">
        <h2 id="removed" className="headline text-2xl">What is removed</h2>
        <ol className="mt-3 space-y-3">
          {REMOVAL_REASONS.map((reason, index) => (
            <li key={reason} className="card p-4">
              <p className="font-semibold">{index + 1}. {REMOVAL_LABEL[reason]}</p>
              <p className="mt-1">{MEANING[reason]}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="not-removed">
        <h2 id="not-removed" className="headline text-2xl">What is never a reason</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li><strong>A viewpoint.</strong> No post is removed, hidden or ranked lower for the political, religious or other position it takes.</li>
          <li><strong>Being wrong.</strong> A claim you believe is false stays up. Challenge it with counter-evidence: the claim is marked Disputed or Contradicted, and the evidence against it sits beside it for everyone to read. Or report the post as <em>false or misleading</em>: it stays up, its claims are checked again at once, and a moderator who agrees adds context, shown with it and on the <Link href="/transparency#record" className="link">public record</Link>.</li>
          <li><strong>Being unpopular, or offending someone.</strong></li>
          <li><strong>Criticising a government, a company, a public figure, or this site.</strong></li>
        </ul>
        <p className="mt-3">A post with weak or no evidence is not removed either. It is simply not carried into the wide feeds: reach is earned by evidence. <Link href="/how-it-works#ranking" className="link">How ranking works</Link></p>
      </section>

      <section aria-labelledby="process">
        <h2 id="process" className="headline text-2xl">How a decision is made</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>Anyone signed in can report a post, naming which of the four rules it breaks and why.</li>
          <li>A moderator decides. The decision and its reason are recorded.</li>
          <li>A removed post leaves a notice in its place saying that it was removed, and under which rule.</li>
          <li>Flags on a fact-check Breakdown (“this breakdown is wrong”) are handled the same way, and both the flag and the decision are public.</li>
        </ul>
        <p className="mt-3">Every decision is on the <Link href="/transparency#record" className="link">public record</Link>.</p>
      </section>
    </article>
  );
}
