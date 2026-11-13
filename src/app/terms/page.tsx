// The Terms of Service. They describe what the site actually does: when the software changes in a way that makes a
// sentence here untrue, the sentence is changed with it (and TERMS_VERSION in lib/site/index.ts moved on).
import type { Metadata } from "next";
import Link from "next/link";

import { ContactLink, Points, Policy, type PolicySection } from "@/components/shell/policy";
import { REMOVAL_LABEL, REMOVAL_REASONS } from "@/lib/moderation";
import { CONTACT_EMAIL, governingLaw } from "@/lib/site";
import { mapboxMaps } from "@/lib/places/map-provider";

export const metadata: Metadata = { title: "Terms of Service", description: "The agreement between you and WePeep." };

const GLANCE = [
  "Open to anyone, with their own email address. A pseudonym is fine.",
  "What you post is public, and it stays yours. Private messages stay between the people in the conversation.",
  "Posts are removed for four reasons only, never for the view they take.",
  "Reach is earned by evidence. Nobody is promised an audience.",
  "Badges and AI analyses inform. They can be wrong, and you can challenge them.",
  "Free, with no hidden fees. You can delete your account at any time.",
];

const sections: PolicySection[] = [
  {
    id: "agreeing",
    title: "Agreeing to these terms",
    body: (
      <>
        <p>
          These terms are an agreement between you and the person who runs WePeep (“we”, “us”). You agree to them, and to the <Link href="/privacy" className="link">Privacy Policy</Link>, when you create an account. If you do not agree, please do not use WePeep.
        </p>
        <p>Reading WePeep needs no account. These terms still apply to how you use what you read.</p>
      </>
    ),
  },
  {
    id: "who",
    title: "Who can use WePeep",
    body: (
      <Points>
        <li>WePeep is open to anyone. You sign in with an email address, confirmed by a link we send to it, or with Google or Apple where they are offered. There is no password.</li>
        <li>Signing in, and everything you do with an account (reporting, commenting, liking, reposting, messaging), is done in the WePeep app. The website is for reading.</li>
        <li>You choose a username. It may be a pseudonym: nothing requires your real name. Do not pretend to be another real person or organisation.</li>
        <li>One account per person. You are responsible for what is done with your account, so keep your email account secure.</li>
        <li>You must be at least 13 to have an account. If you are under 17, a parent or guardian must agree first, your account has stricter settings that you cannot change, and they can see how long you use the app and set limits on it. They cannot read your messages.</li>
        <li>If you agree for a teen, you confirm that you are at least 18 and are their parent or guardian.</li>
      </Points>
    ),
  },
  {
    id: "your-content",
    title: "Your content",
    body: (
      <>
        <p>
          What you post stays yours. So that WePeep can work, you give us permission to store it, to show it publicly, and to process it to provide the service. That includes sending the text of your claims, your post and the evidence attached to it to our AI provider so that the fact-check can be written. This permission ends when you delete the content or your account, except for records we keep as the <Link href="/privacy" className="link">Privacy Policy</Link> describes.
        </p>
        <p><strong>Everything you post is public</strong>: a written report, a clip recorded with the app&apos;s camera, a photo, a comment, a reply. Anyone can read it without an account. Another member can cite your post as evidence for a claim of their own, and can repost it, which shows it on their profile and to the people who follow them. Private messages are the exception: only the people in the conversation can read them.</p>
        <p>You can edit or delete what you post. An edit is marked, and the earlier wording stays readable. A claim other people have attached evidence to or challenged cannot be edited away, though you can delete the whole post.</p>
        <p>You are responsible for what you post. Only post things you have the right to share, including the photos, video and documents you upload. Think about the safety of the people in your footage as well as your own: you can blur faces in a photo or a video before it is published.</p>
      </>
    ),
  },
  {
    id: "claims",
    title: "Claims and evidence",
    body: (
      <Points>
        <li>When you mark a sentence as a claim, you are saying it is a statement of fact that can be checked.</li>
        <li>Attach evidence honestly. Do not fabricate a document, alter footage to mislead, or describe a source as saying something it does not say.</li>
        <li>Anyone may attach evidence for or against your claim, and anyone may challenge it. That is how the site works, and it is not harassment.</li>
        <li>Do not create several accounts, or coordinate with others, to make one source look like several.</li>
      </Points>
    ),
  },
  {
    id: "not-allowed",
    title: "What is not allowed",
    body: (
      <>
        <p>These things are removed, and they are set out in full in the <Link href="/help#rules" className="link">community guidelines</Link>:</p>
        <Points>
          {REMOVAL_REASONS.map((reason) => (
            <li key={reason}>{REMOVAL_LABEL[reason]}</li>
          ))}
        </Points>
        <p>And do not:</p>
        <Points>
          <li>break the law, or help anyone else to;</li>
          <li>try to get into someone else&apos;s account, or into parts of WePeep you are not allowed in;</li>
          <li>interfere with the service, overload it, or use it to attack another website (for example through evidence links);</li>
          <li>collect information about members with automated tools;</li>
          <li>use a program to post, reply, like, follow or send messages for you, post or send the same thing over and over, or get round the limits the site sets on how much one account may do.</li>
        </Points>
      </>
    ),
  },
  {
    id: "copyright",
    title: "Copyright",
    body: (
      <>
        <p>
          If something posted on WePeep uses a photo, a video or writing you own without your permission, send a copyright notice: open the post, choose
          &ldquo;Is it about you?&rdquo;, then &ldquo;It uses my work without my permission&rdquo;, or write to <a href={`mailto:${CONTACT_EMAIL}`} className="link">{CONTACT_EMAIL}</a>. A notice
          says what the work is, where it is used, how to reach you (a postal address or a phone number, and an email address), that you believe in good
          faith the use is not allowed by you, your agent or the law, and, under penalty of perjury, that what it says is accurate and that you own the
          right or may act for whoever does; and it is signed (your full name, typed). A notice that has all of this takes the post down.
        </p>
        <p>
          Its reporter is told, and may answer with a counter-notice: that they believe, under penalty of perjury, it was taken down by mistake or because
          it was misidentified, with their name, address and signature, and that they accept the jurisdiction of the federal court for their address (or,
          outside the United States, any court where WePeep may be found) and service from whoever sent the notice. The post then goes back up ten to
          fourteen working days later, unless the notice&apos;s sender tells us they have gone to court.
        </p>
        <p>An account whose posts are taken down on copyright notices again and again may be closed.</p>
      </>
    ),
  },
  {
    id: "intimate-images-and-children",
    title: "Intimate images, and children",
    body: (
      <Points>
        <li>A nude, sexual or intimate picture or video of someone, real or made with AI, posted without their consent, is taken down within 48 hours of their asking, with any copy of it we know of. Anyone it shows can ask, with no account: &ldquo;Is it about you?&rdquo;, on the post.</li>
        <li>Anything that sexually abuses or exploits a child is taken down at once and reported to the National Center for Missing &amp; Exploited Children, as the law requires; what was posted is kept, out of everyone&apos;s reach, for as long as the law requires, and the account is closed.</li>
      </Points>
    ),
  },
  {
    id: "viewpoints",
    title: "Viewpoints",
    body: (
      <p>
        We do not remove, hide or rank a post lower for the political, religious or other position it takes, for being unpopular, or for being wrong. A claim you think is false is answered with evidence, not deletion. This is a commitment about how we run WePeep; it does not stop us removing what the four rules above cover.
      </p>
    ),
  },
  {
    id: "ranking",
    title: "Ranking and reach",
    body: (
      <p>
        Where a post appears is decided by the evidence behind its claims and by time, as <Link href="/help#ranking" className="link">How it works</Link> explains. Likes, comments, replies, reposts and views do not count. A repost shows a post to the people who follow the person who reposted it, and moves it nowhere else. We do not promise any post an audience, and a post with little or no evidence is not carried into the wide feeds. We may change the formula; when we do, the explanation on that page changes with it.
      </p>
    ),
  },
  {
    id: "fact-check",
    title: "Badges and the AI fact-check",
    body: (
      <>
        <p>
          Each claim carries a badge decided by fixed rules on the evidence attached to it, and a Breakdown written by an AI model, which names the model. They are information to help you judge, not verdicts: the analysis can be wrong, sources can disagree, and what is known can change. An AI analysis is not professional advice of any kind.
        </p>
        <p>
          If you think a Breakdown is wrong you can flag it. The flag, your reason and the moderator&apos;s decision are public. A badge or an analysis is about a claim, never a judgement of you as a person.
        </p>
      </>
    ),
  },
  {
    id: "news",
    title: "Newsroom reports",
    body: (
      <p>
        Home&apos;s feed includes headlines published by news organisations, each marked as a newsroom&apos;s report, with their own short summaries, the picture they gave with the story (as a small copy) and links to their sites. Those articles and pictures belong to their publishers, who are responsible for them. The Reliability score on a story is the AI&apos;s judgement of how much stands behind a report, and the lean shown with it is the general lean of the outlet as commonly published. Neither is a statement by us that a report is true or false, and neither is endorsed by the publisher. A headline stays available for up to a week after it was published.
      </p>
    ),
  },
  {
    id: "moderation",
    title: "Moderation",
    body: (
      <>
        <p>
          Anyone signed in can report a post, naming which of the five rules it breaks. A moderator decides, and writes down why. A removed post leaves a notice saying that it was removed and under which rule. Decisions are listed on the <Link href="/transparency#record" className="link">public record</Link>.
        </p>
        <p>We may close an account that is used to break these terms repeatedly or seriously.</p>
      </>
    ),
  },
  {
    id: "messages",
    title: "Private messages",
    body: (
      <>
        <p>You can write privately to another member, or to a group of up to twenty, and share a news article, a post or a photo. The same four rules apply to messages as to posts, and so does the law: do not use messages to threaten, to harass, or to send advertising nobody asked for.</p>
        <p>You choose who may start a conversation with you or add you to a group, and you can block anyone. A message from someone you do not follow waits as a request: you accept it, decline it, or block the sender, and until you accept they can send only a few messages and are not told you have read them. Moderators cannot open a private conversation. If a message breaks the rules, report it: a moderator then sees that message, and only that one, and can remove it. You can also block the person.</p>
      </>
    ),
  },
  ...(mapboxMaps
    ? [{ id: "maps", title: "Maps", body: <p>The maps on WePeep are drawn by Mapbox, from map data by OpenStreetMap&apos;s contributors, both credited on the map. Mapbox handles what your browser sends it under <a href="https://www.mapbox.com/legal/privacy" className="link" target="_blank" rel="noopener noreferrer">Mapbox&apos;s Privacy Policy</a>.</p> }]
    : []),
  { id: "price", title: "Price", body: <p>WePeep is free. There are no fees, hidden or otherwise. If that ever changes you will be told in advance, and nothing will be charged without your explicit agreement.</p> },
  { id: "emails", title: "Emails", body: <p>We send one kind of email: the sign-in link you ask for. We send no newsletters or marketing.</p> },
  {
    id: "leaving",
    title: "Leaving, or being removed",
    body: (
      <p>
        You can delete your account whenever you like, from Settings. Deleting it removes what you posted, as the <Link href="/privacy#rights" className="link">Privacy Policy</Link> describes. The parts of these terms that by their nature should continue, such as the disclaimers and the limits on liability, continue after an account ends.
      </p>
    ),
  },
  {
    id: "disclaimers",
    title: "Disclaimers",
    body: (
      <p>
        WePeep is provided “as is” and “as available”. To the extent the law allows, we make no promises that it will be uninterrupted, error-free or fit for a particular purpose, and we may change or stop features. Content posted by members is theirs, not ours, and we do not vouch for it. Reports on WePeep are written by members of the public and may be mistaken: check what matters before you act on it.
      </p>
    ),
  },
  {
    id: "liability",
    title: "Limitation of liability",
    body: (
      <p>
        To the extent the law allows, we are not liable for indirect, incidental, special or consequential losses, or for lost data or profits, arising from your use of WePeep, and our total liability to you for any claim is limited to US$50. Nothing in these terms limits liability that the law does not allow to be limited, or takes away rights you have as a consumer where you live.
      </p>
    ),
  },
  {
    id: "law",
    title: "Governing law",
    body: <p>These terms are governed by {governingLaw()}. A dispute will be resolved in the courts with jurisdiction under that law, unless the law where you live gives you the right to bring it there.</p>,
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: <p>If we change these terms, we will update them here with a new effective date. If you keep using WePeep after a change, the new terms apply to you. If you do not agree with them, you can delete your account.</p>,
  },
  { id: "contact", title: "Contact", body: <p>Questions about these terms: <ContactLink />.</p> },
];

export default function TermsPage() {
  return <Policy title="Terms of Service" lead={<p>The rules for using WePeep, in plain words.</p>} glance={GLANCE} sections={sections} />;
}
