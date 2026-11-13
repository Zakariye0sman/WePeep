// (On the Help page since 5 November 2026, the owner: "One Help page"; it was a page of its own until then.)
// The community guidelines (the owner, 12 November 2026: "clear rules against naming or hunting suspects and posting
// private people's details"): how to report without hurting anyone, and the whole of what can get a post removed,
// published in full.
import Link from "next/link";

import { REMOVAL_LABEL, REMOVAL_REASONS, type RemovalReason } from "@/lib/moderation";


const MEANING: Record<RemovalReason, string> = {
  ILLEGAL_CONTENT: "Material that is against the law to publish, such as content a court has ordered removed.",
  DOXXING: "Publishing a private person's home address, phone number, identity documents or similar details so that they can be found or harassed. Reporting what a public official did in their public role is not doxxing.",
  CREDIBLE_THREAT: "A statement that someone intends to hurt a person or a group, or that urges others to, where it could reasonably be acted on.",
  NAMING_SUSPECTS: "Saying or showing who you think did something wrong (a name, a face, a car's plate, a home, a school or a workplace) before the police have named them, or calling on people to find, follow or confront them. Report what happened, and leave who did it to the police: a wrong name can ruin an innocent person's life, and a right one can wreck a trial.",
  INTIMATE_IMAGE: "A nude, sexual or intimate picture or video of someone, real or made with AI, posted without their consent. It is taken down within 48 hours of their asking (Is it about you?, on the post).",
  COPYRIGHT: "Someone else's photo, video or writing, used without their permission, once whoever owns it sends a copyright notice. The reporter can answer it with a counter-notice.",
  CHILD_SAFETY: "Anything that sexually abuses or exploits a child. It is taken down at once, kept out of everyone's reach, and reported to the National Center for Missing & Exploited Children, as the law requires.",
  SPAM: "Advertising, scams, or the same thing posted over and over to flood a feed.",
};

export function Rules() {
  return (
    <article className="max-w-3xl space-y-8">
      <header>
        <h2 className="headline text-3xl">Community guidelines</h2>
        <p className="mt-3 text-lg text-ink-soft">How to report without hurting anyone, and the complete list of reasons a post can be removed. There is no other, and the software has no way to record one.</p>
      </header>
      <section aria-labelledby="report-well">
        <h3 id="report-well" className="headline text-2xl">Report what happened, not who you think did it</h3>
        <ul className="mt-3 list-disc space-y-2 pl-6">
          <li><strong>Never name or hunt a suspect.</strong> Do not say, show or hint who you think did it: no names, faces, car plates, homes, schools or workplaces, and no calls to find, follow or confront anyone. Tell the police what you know. A post that does is taken down.</li>
          <li><strong>Never post a private person&apos;s details.</strong> Their home address, phone number, identity documents, car plate, or where they or their children can be found. Reporting what a public official did in their public role is not this. A post that does is taken down.</li>
          <li><strong>Protect the people in your pictures.</strong> Blur the faces of bystanders, children and people who are hurt (the editor&apos;s <em>Blur faces</em> does it on your phone), and mark anything that shows injury, violence or death as upsetting, so that it is covered until someone chooses to see it.</li>
          <li><strong>Say what you saw, and how you know.</strong> Mark what you claim as claims and attach your evidence. A wrong post is not removed: it is answered with evidence.</li>
        </ul>
      </section>

      <section aria-labelledby="removed">
        <h3 id="removed" className="headline text-2xl">What is removed</h3>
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
        <h3 id="not-removed" className="headline text-2xl">What is never a reason</h3>
        <ul className="mt-3 list-disc space-y-2 pl-6">
          <li><strong>A viewpoint.</strong> No post is removed, hidden or ranked lower for the political, religious or other position it takes.</li>
          <li><strong>Being wrong.</strong> A claim you believe is false stays up. Challenge it with counter-evidence: the claim is marked Disputed or Contradicted, and the evidence against it sits beside it for everyone to read. Or report the post as <em>false or misleading</em>: it stays up, its claims are checked again at once, and a moderator who agrees adds context, shown with it and on the <Link href="/transparency#record" className="link">public record</Link>.</li>
          <li><strong>Being unpopular, or offending someone.</strong></li>
          <li><strong>Criticising a government, a company, a public figure, or this site.</strong></li>
        </ul>
        <p className="mt-3">A post with weak or no evidence is not removed either. It is simply not carried into the wide feeds: reach is earned by evidence. <Link href="/help#ranking" className="link">How ranking works</Link></p>
      </section>

      <section aria-labelledby="process">
        <h3 id="process" className="headline text-2xl">How a decision is made</h3>
        <ul className="mt-3 list-disc space-y-2 pl-6">
          <li>Anyone signed in can report a post, naming which of the five rules it breaks and why.</li>
          <li>A moderator decides. The decision and its reason are recorded.</li>
          <li>A removed post leaves a notice in its place saying that it was removed, and under which rule.</li>
          <li>Flags on a fact-check Breakdown (“this breakdown is wrong”) are handled the same way, and both the flag and the decision are public.</li>
        </ul>
        <p className="mt-3">Every decision is on the <Link href="/transparency#record" className="link">public record</Link>.</p>
      </section>
    </article>
  );
}
