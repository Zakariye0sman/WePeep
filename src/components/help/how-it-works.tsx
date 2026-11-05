// (On the Help page since 5 November 2026, the owner: "One Help page"; it was a page of its own until then.)
// How WePeop works, in plain words. The numbers on this page are read from the code that does the ranking
// (lib/posts/ranking.ts), so the page cannot say one thing while the site does another.
import Link from "next/link";

import { StatusBadge } from "@/components/claims/badge";
import { StatusLabel } from "@/components/posts/status-label";
import { ON_SCENE_METRES } from "@/lib/posts/capture";
import { STATUS_MEANING } from "@/lib/posts/labels";
import { BADGE_MEANINGS } from "@/lib/claims/meaning";
import type { EvidenceType } from "@/lib/claims/status";
import { EVIDENCE_TYPE_LABEL } from "@/lib/site/format";
import {
  BREAKING_RECENCY_FLOOR,
  EVIDENCE_TYPE_WEIGHT,
  LABEL_WEIGHT,
  LOCAL_HALF_LIFE_HOURS,
  NEARBY_HALF_LIFE_HOURS,
  NEARBY_KM,
  MAX_HELPFUL_BOOST,
  NO_CLAIMS_SCORE,
  RANKING_VERSION,
  STATUS_FLOOR,
  STATUS_WEIGHT,
} from "@/lib/posts/ranking";


const percent = (value: number) => `${Math.round(value * 100)}%`;
const byWeight = <T extends string>(weights: Record<T, number>) => (Object.entries(weights) as [T, number][]).sort((a, b) => b[1] - a[1]);

export function HowItWorks() {
  return (
    <article className="max-w-3xl space-y-10">
      <header>
        <h2 className="headline text-3xl">How it works</h2>
      </header>

      <section aria-labelledby="reporting">
        <h3 id="reporting" className="headline scroll-mt-20 text-2xl">1. Anyone can report</h3>
        <div className="mt-3 space-y-3">
          <p>Reporting is done in the WePeop app; the website is for reading.</p>
          <p>The camera icon at the bottom of the app opens the camera: tap for a picture or hold to record, then say in a line what it shows, and post. That is a clip. Clips are read one after another, newest first, and each is a post like any other, with a place, and room for claims, evidence and replies. Beside each clip you can like it, read and write its comments, repost it and report it.</p>
          <p>You can post a report, footage, or a local issue from your phone. A post says where it happened (the town or neighbourhood) and shows two times: when it was posted, and when you say it happened.</p>
          <p><strong>Your safety comes first.</strong></p>
          <ul className="list-disc space-y-1 pl-5">
            <li>Every photo, video and document is rewritten before it is published, so the location, time and device details hidden inside the file are removed.</li>
            <li>You can blur faces in a photo before it leaves your phone. The original is never uploaded.</li>
            <li>You can blur faces in a video too: you mark each face, and the site makes a blurred copy and deletes the unblurred one before anything is shown.</li>
            <li>Posts are tagged to a town or neighbourhood. Your exact position is stored only if you choose to share it for that post.</li>
            <li>You can report under a pseudonym. Your email is used to sign you in and is never shown.</li>
          </ul>
          <h4 id="offline" className="scroll-mt-20 pt-2 font-semibold">Reporting with no connection</h4>
          <p>A report does not have to wait for a signal.</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>If the connection goes while you are writing, carry on. A file that cannot be sent is kept on your device, and when you publish, the report is kept there too. It is published by itself as soon as WePeop is open with a connection.</li>
            <li>If you open WePeop with no connection, the &ldquo;You&apos;re offline&rdquo; page lets you write a report and choose its files. It is saved on your device. When you are back online you open it, blur any faces, mark its claims and publish it. It is never published without you: faces can only be blurred in the editor.</li>
            <li>A report is published once, however many times your device has to try.</li>
            <li>Until it is published a report is only on your device. You can see what is waiting, send it or delete it on the <Link href="/outbox" className="link">On this device</Link> page.</li>
            <li>It is sent while WePeop is open. Nothing sends it while the app is closed.</li>
          </ul>
          <h4 id="credentials" className="scroll-mt-20 pt-2 font-semibold">Content Credentials: where a picture came from</h4>
          <p>
            Some cameras, phones and editing programs sign the files they make, using an open standard called Content Credentials (C2PA). The signature says what made the file, whether it is a capture or was made with AI, and it breaks if the file is changed afterwards.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>When you upload a file that carries them, WePeop checks them and shows the result with your post: what made the file, who signed it, and whether the signature holds.</li>
            <li>A file whose credentials say it was made with AI is labelled as such. A file whose credentials do not hold is labelled too.</li>
            <li>Most files carry none. That says nothing against them: most cameras and phones do not sign yet.</li>
            <li>Credentials can also hold a name or a position. WePeop keeps none of that: only what made the file, the company that signed it, and what kind of thing it says it is. The credentials themselves are removed with the rest of the file&apos;s hidden details.</li>
            <li>The copy WePeop publishes is signed in turn, where the site has a certificate to sign with. It records that hidden details were removed and whether faces were blurred, so anyone who downloads it can check it has not been changed since.</li>
            <li>A photo whose faces you blur loses its camera&apos;s credentials, because the blurring happens on your device before the photo is sent. Your safety comes before the proof.</li>
          </ul>
          <h4 id="verified" className="scroll-mt-20 pt-2 font-semibold">Check marks</h4>
          <p>
            A check mark beside a name means WePeop confirmed who runs the account, and its profile says as what (a reporter at a paper, a council, an organisation). It says nothing about whether what they post is true: their claims carry their evidence like anyone&apos;s. Changing the display name takes the check mark away until the account is confirmed again.
          </p>
        </div>
      </section>

      <section aria-labelledby="badges">
        <h3 id="badges" className="headline scroll-mt-20 text-2xl">2. Claims carry their evidence</h3>
        <div className="mt-3 space-y-3">
          <p>When you write a post you mark which sentences are claims of fact, and attach evidence to each: a document, footage, an official record, a news article, data. Anyone else can attach evidence too, for the claim or against it.</p>
          <p>Each claim then carries one of five badges:</p>
          <ul className="space-y-2">
            {BADGE_MEANINGS.map(({ status, when }) => (
              <li key={status} className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
                <span className="sm:w-56 sm:shrink-0"><StatusBadge status={status} /></span>
                <span>{when}</span>
              </li>
            ))}
          </ul>
          <h4 className="pt-2 font-semibold">What counts as an independent source</h4>
          <p>Ten links are not ten sources if they lead back to one place. Evidence counts as <em>one</em> source when it comes from the same outlet or the same person, from outlets with the same owner, or from reports that all repeat one original (a wire story, a single press release). An opinion piece shows that someone holds a view; it never counts as a source for or against a claim of fact.</p>
          <p>If you disagree with a claim, challenge it with counter-evidence: the claim becomes Disputed, and everyone can see both sides. A post that is false or misleading can be reported as such; it is never taken down for it.</p>
          <h4 id="labels" className="scroll-mt-20 pt-2 font-semibold">Every post&apos;s label</h4>
          <p>Every post carries one label, worked out from its claims&apos; badges and from verifiers, and from nothing else:</p>
          <ul className="space-y-2">
            {(["VERIFIED", "UNVERIFIED", "DISPUTED", "FALSE"] as const).map((status) => (
              <li key={status} className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
                <span className="sm:w-56 sm:shrink-0"><StatusLabel status={status} /></span>
                <span>{STATUS_MEANING[status]}</span>
              </li>
            ))}
          </ul>
          <p>Verifiers are trained reviewers, trusted members of the community and partner newsrooms. A verifier&apos;s decision shows their name, says what was checked and links the sources. Nobody labels their own post. A reporter can appeal a Disputed or False label, and a verifier who did not make the decision looks at it again.</p>
          <p><strong>Popularity never changes a label.</strong> A post with a million likes and nothing behind it still says Unverified. People who say &ldquo;I saw this too&rdquo; add to how well supported a post is (the bar beside its label, with its sources and other angles), never to the label itself.</p>
          <p>A post also says whether it is firsthand, analysis or opinion. An opinion says Opinion instead of Unverified, and can still be found disputed or false. A picture or video recorded with WePeop&apos;s camera within {ON_SCENE_METRES} m of the place it is about says On scene: the reporter&apos;s phone works out the distance, and where they stood is never kept. One chosen from a phone says Uploaded, not recorded in app.</p>
          <p>When a post&apos;s label gets worse, or its reporter corrects it, the people who saw or shared it are told.</p>
        </div>
      </section>

      <section aria-labelledby="ranking">
        <h3 id="ranking" className="headline scroll-mt-20 text-2xl">3. Reach is earned by evidence, not engagement</h3>
        <div className="mt-3 space-y-3">
          <p><strong>Likes, replies, reposts, shares and views do not move a post.</strong> They are counted and shown, and that is all. A post&apos;s reach comes only from its claims.</p>
          <p>A repost passes a post on to the people who chose to follow you: it is listed on your profile and in their Following feed, and nowhere else. It does not raise the post in Breaking, Nearby or the clips.</p>
          <p>Each claim gets a score from 0 to 1, made of two things:</p>
          <ol className="list-decimal space-y-3 pl-5">
            <li>
              <strong>Its badge.</strong>{" "}
              {byWeight(STATUS_WEIGHT).map(([status, weight], index) => (
                <span key={status}>
                  {index ? ", " : ""}
                  {status.charAt(0) + status.slice(1).toLowerCase()} counts {percent(weight)}
                </span>
              ))}
              .
            </li>
            <li>
              <strong>How strong the evidence is.</strong> Each <em>independent</em> source adds weight by the best thing it gave:{" "}
              {byWeight(EVIDENCE_TYPE_WEIGHT).map(([type, weight], index) => (
                <span key={type}>
                  {index ? ", " : ""}
                  {EVIDENCE_TYPE_LABEL[type as EvidenceType].toLowerCase()} {percent(weight)}
                </span>
              ))}
              . Every further independent source helps, each a little less than the last. More links from a source already counted add nothing.
            </li>
          </ol>
          <p>
            The badge gives {percent(STATUS_FLOOR)} of a claim&apos;s score by itself; the strength of the evidence gives the rest. A post&apos;s score is the average of its claims&apos; scores. A post with no marked claims scores {NO_CLAIMS_SCORE}: it is not hidden, and it is not boosted.
          </p>
          <p>
            Readers can mark a piece of evidence as having helped. That can raise the weight of that one piece by at most {percent(MAX_HELPFUL_BOOST - 1)}. It cannot change a badge, and it cannot lift a claim with no evidence.
          </p>
          <h4 className="pt-2 font-semibold">What each feed does with the score</h4>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Breaking</strong>: every new report in the order it came, newest first: in breaking news, time is what matters. A report shown to be false is left out of it.</li>
            <li>
              <strong>Nearby</strong>: what was reported within {NEARBY_KM} km of your place, ranked by accuracy, relevance, recency and track record. Its recency halves every {NEARBY_HALF_LIFE_HOURS} hours; its evidence counts as in the score above (a new report with none still appears, at {percent(BREAKING_RECENCY_FLOOR)}); its label weighs it (Verified ×{LABEL_WEIGHT.VERIFIED}, Disputed ×{LABEL_WEIGHT.DISPUTED}, False ×{LABEL_WEIGHT.FALSE}); a place farther off counts less, down to half at {NEARBY_KM} km; and its reporter&apos;s earlier posts count a little, between ×0.8 (all found false) and ×1.2 (all verified), a newcomer in the middle.
            </li>
            <li><strong>A place&apos;s page</strong>: newest first, a report losing half its place every {LOCAL_HALF_LIFE_HOURS} hours, the better evidenced first among those of the same age.</li>
            <li><strong>Following</strong>: everything from who and what you follow, and what the people you follow reposted, newest first, whatever its score.</li>
          </ul>
          <p>Likes, views, shares and watch time are in none of it.</p>
          <p className="hint">This is version {RANKING_VERSION} of the formula. The numbers above are read from the running code.</p>
        </div>
      </section>

      <section aria-labelledby="fact-check">
        <h3 id="fact-check" className="headline scroll-mt-20 text-2xl">4. The fact-check shows its work</h3>
        <div className="mt-3 space-y-3">
          <p>Every claim has a <strong>Breakdown</strong>: tap the claim to open it. It shows the rating and why, how many sources there are and how many are truly independent, what each piece of evidence does and does not show, where the claim seems to have come from, how loaded its wording is, and what would change the rating.</p>
          <p><strong>The Breakdown is written by an AI model, and says so.</strong> It names the model and the date. Here is what it is and is not allowed to do:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>It is given only the claim, its post and the attached evidence. It is told to judge on that alone and to say “insufficient evidence” when the material does not settle the question.</li>
            <li>The site reads the linked pages for it. A page that could not be read is marked as not read; an uploaded photo or video is described, not viewed.</li>
            <li>Its answer is checked before it is stored. Anything it names that it was not given, such as a source, a link, or a quoted phrase, is removed.</li>
            <li>It does not count sources. The counts come from fixed rules in the code.</li>
            <li>It can lower a badge (the links are there, but they do not show what the claim says). It can never raise one above what the attached evidence earns by the rules above.</li>
            <li>It describes how a claim is worded. Wording is not part of the rating, and no claim is rated lower for the view it takes.</li>
            <li>When evidence is added, a new analysis is written. Earlier versions are kept and listed.</li>
          </ul>
          <p>
            It can be wrong. Every Breakdown has a “This breakdown is wrong” link. Flags, their reasons and the moderator&apos;s decision are public: see the <Link href="/transparency#record" className="link">public record</Link>. If a flag is upheld the analysis is withdrawn and the badge goes back to what the evidence alone gives.
          </p>
        </div>
      </section>

      <section aria-labelledby="news">
        <h3 id="news" className="headline scroll-mt-20 text-2xl">5. Newsroom reports</h3>
        <div className="mt-3 space-y-3">
          <p>
            Among the posts on <Link href="/" className="link">Home</Link> are what the newsrooms are reporting, each marked as a newsroom&apos;s report, with its outlet and the outlet&apos;s lean: Left, Leans left, Unbiased, Leans right or Right. The lean comes from the general lean of the <em>outlet</em>, as media-bias reviewers commonly publish it. It is not a judgement of the article. “Unbiased” means the outlet is rated as not leaning to either side. An outlet that has not been rated says so, and is never guessed at. A newsroom&apos;s report is never mixed up with an eyewitness&apos;s post: the two are shown differently, and rated differently.
          </p>
          <p>Each report has a <strong>Reliability</strong> from 0% to 100%, and the words beside it say what it rests on:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Single report</strong>: no other newsroom WePeop follows is reporting it yet.</li>
            <li><strong>Corroborated</strong>: another newsroom is independently reporting the same story.</li>
            <li><strong>Widely corroborated</strong>: several newsrooms are, or newsrooms on every side.</li>
          </ul>
          <p>
            The number is decided by WePeop&apos;s AI, with its reasons shown. It is given the headline, the publisher&apos;s own summary and which other newsrooms are reporting the same story. It cannot look anything up, and it is told to judge the report and not the name on it: an outlet&apos;s reputation or side is never a reason. Until it has scored a report there is no number, and opinion pieces are never given one.
          </p>
          <p>
            A low number means little stands behind a report <em>yet</em>, which is normal for a new or exclusive story. It is not a finding that the report is wrong. Two newsrooms with one owner count as one.
          </p>
          <p>
            A <strong>Blindspot</strong> is a story that outlets on one side are reporting and none on the other is: at least three rated outlets, four in five of them on that side. Someone who reads only the other side may not have seen it. It counts only the outlets WePeop reads, not every outlet there is.
          </p>
          <p>A newsroom&apos;s report stays for a week after it was published, and the outlets take turns, so that no outlet fills the feed however much it publishes.</p>
          <p>
            You read the publisher&apos;s summary here and the article itself on their site. You can send a story to someone in a private message. A news article attached to a claim as evidence counts as one source like any other.
          </p>
        </div>
      </section>

      <section aria-labelledby="moderation">
        <h3 id="moderation" className="headline scroll-mt-20 text-2xl">6. What gets removed</h3>
        <p className="mt-3">
          Very little. Four things are removed: illegal content, doxxing, credible threats and spam. Nothing is removed for the view it takes. A claim you think is false is answered with evidence, not deletion. The full text is on the <Link href="/help#rules" className="link">rules page</Link>.
        </p>
      </section>
    </article>
  );
}
