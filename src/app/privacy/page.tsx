// The Privacy Policy. It describes what the software actually does: each statement here corresponds to code (the data
// model in prisma/schema.prisma, uploads in lib/media, the fact-check in lib/factcheck, housekeeping in lib/housekeeping,
// copies of the data in lib/backups). When the software changes in a way that makes a sentence untrue, the sentence
// is changed with it.
import type { Metadata } from "next";
import Link from "next/link";

import { ContactLink, Points, Policy, type PolicySection } from "@/components/shell/policy";
import { BACKUP_KEPT_DAYS } from "@/lib/site/backups";
import { FEEDBACK_KEPT_DAYS, HANDLED_FEEDBACK_KEPT_DAYS } from "@/lib/site/feedback";
import { TIP_DAYS } from "@/lib/accounts/tips";
import { UNPOSTED_UPLOAD_HOURS } from "@/lib/site/housekeeping";
import { PARTS_KEPT_HOURS } from "@/lib/media/part-rules";
import { DATA_LOCATION, OPERATOR_COUNTRY, SESSION_DAYS, SIGNIN_LINK_MINUTES } from "@/lib/site";
import { databaseHolder } from "@/lib/site/database-holder";

/** Who holds the database: Supabase once the data is there (lib/site/database-holder.ts), or the person who runs WePeep. */
const holder = databaseHolder();
import { mapboxMaps } from "@/lib/places/map-provider";
import { turnstileOn } from "@/lib/accounts/turnstile";
import { phoneVerificationOn } from "@/lib/accounts/phone";
import { WATCHED_DAYS } from "@/lib/posts/changes";

export const metadata: Metadata = { title: "Privacy Policy", description: "What WePeep collects, why, who else sees it, how long it is kept, and what you can do about it." };

const GLANCE = [
  "We don't sell your data.",
  "Your email signs you in and is never shown. You can post under a pseudonym.",
  "What you post is public. Location is a town or neighbourhood unless you choose to share more.",
  "Location, time and device details are removed from every file you upload.",
  "Claims and their evidence go to our AI provider for the fact-check, and a post's words to tell its language and translate it, without your email.",
  "Private messages are read only by the people in the conversation, and go to the AI only when one of them taps Translate under a message.",
  "Delete your account at any time from Settings, and what you posted goes with it.",
];

const sections: PolicySection[] = [
  {
    id: "who-we-are",
    title: "Who we are",
    body: (
      <p>
        WePeep is run by an individual in the {OPERATOR_COUNTRY}, who is responsible for your personal data (the “controller” under data-protection law). “We” and “us” in this policy mean the person who runs WePeep. You can reach us at <ContactLink />.
      </p>
    ),
  },
  {
    id: "collect",
    title: "What we collect",
    body: (
      <>
        <h3 className="font-semibold">Your account</h3>
        <Points>
          <li>Your email address. It is how you sign in, and it is never shown to anyone on the site. There is no password.</li>
          <li>Your username, and a display name, a short bio, a profile picture, a cover picture and a link if you add them. None of them has to be your real name or your face. A profile picture and a cover are stripped of their hidden details like any upload; when you change one or take it off, the old one is deleted.</li>
          <li>The posts you pinned to the top of your profile (three at most), if you pinned any.</li>
          <li>
            The town or neighbourhood you choose as your place, if you choose one. If you tap &ldquo;Use my current location&rdquo; to fill it in, your device asks you first; then its position is sent to our server rounded to about a kilometre, used once to find the name of the town, and not stored. Only the place name you save is kept.
          </li>
          <li>
            Nothing of what you type into a box for a place (for a post, a clip, your own place, or a search of the map). It is sent to our server as you type, to suggest places: the places on WePeep, and the cities and towns of the United States from the Census Bureau&apos;s list. Before you type, the box suggests your own place, the places you posted from in the last 60 days and the places near your own. If your browser already lets WePeep know where you are (WePeep does not ask for that here), the box also suggests the town you are in now, and a new post, clip or sound report starts with that town in place of your own, saying so: your device rounds its position to about a kilometre and sends that to our server, which finds the town&apos;s name and does not keep the position. The suggestions are put in order of how far away they are on your device; its position is not sent for that.
          </li>
          <li>Which version of the Terms and this policy you agreed to, and when.</li>
          <li>Your sign-in sessions, and whether you are a moderator.</li>
          <li>If you add a passkey: its public key and id, the name you gave it, how many times your phone says it has been used, and when it was added and last used. Its private key stays on your phone or in your password manager. We never see your fingerprint or face, and we learn nothing about the device.</li>
          <li>The choices you make in Settings: who may message you, reply to your posts, mention you and respond to your posts with footage; whether your place is on your profile and whether you are found by a search for people; whether others see that you have read their message and when you were last here; whether others may see who follows you and whom you follow; and which kinds of notification you have switched off.</li>
          <li>When you were last using WePeep, to the minute. Only the latest time is kept. It is shown only to someone you are in a conversation with, and only if you and they both allow it.</li>
          <li>If you sign in with Google: the account identifier, name, email address and picture Google sends us. We use the email address; the name and picture are not displayed.</li>
          <li>If you sign in with Apple: the account identifier and the email address Apple sends us. We do not ask Apple for your name. If you choose Apple&apos;s &ldquo;Hide My Email&rdquo;, the address we get is the private one Apple makes for you, and that is all we know.</li>
        </Points>
        <h3 className="pt-2 font-semibold">What you post</h3>
        <Points>
          <li>Your posts, clips, comments and replies, the sentences you mark as claims, the evidence you attach to your own claims and to other people&apos;s, and your challenges.</li>
          <li>The place a post is tagged to, the time you posted it, and the time you say it happened.</li>
          <li>An exact position, <strong>only</strong> if you choose to share one for that post. By default a post carries the name of a town or neighbourhood and nothing more precise. Others see an exact position only to about 500 metres until it has been checked, and for good if it is near a shelter, a clinic or a social facility, or a spot you have posted from several times in a month. An anonymous post never carries one.</li>
          <li>Whether a post is firsthand, analysis or opinion, as you say when you write it. Its label (Verified, Unverified, Disputed or False) is worked out from its claims&apos; evidence and from verifiers, and shown with it.</li>
          <li>Whether each picture or video was recorded with WePeep&apos;s camera or chosen from your phone, and, only if you let your phone work it out, how far from the post&apos;s place it was recorded, in metres. Your phone works out the distance; your position is not sent. The post shows it as &ldquo;On scene&rdquo; or, rounded, how far. If your phone&apos;s compass says so, which way the camera faced (a bearing from north, nothing more), shown on an event&apos;s map as the direction it was filmed.</li>
          <li>If a file you post is the same file someone else posted here before, that it is: your post then credits them as the first to post it.</li>
          <li>A sound recording you post as a report (&ldquo;Sound only&rdquo;), like any file: without its hidden details. A voice can identify the person speaking, yours too.</li>
          <li>The words you put on a video (captions and labels) and the descriptions you give your pictures and videos for people who cannot see them: shown with them.</li>
          <li>If you ask someone to be a co-author of your post, or are asked: who, and whether they accepted. A co-authored post says so and is on each co-author&apos;s profile.</li>
          <li>If you respond to someone&apos;s post with footage: your post quotes theirs, and joins its event.</li>
          <li>A note you propose on a post, and how you rated others&apos; notes. A note that is shown says it comes from people on WePeep, without your name; moderators can see whose it is.</li>
          <li>The posts you said you are not interested in, and the hour you chose for your daily briefing. Only you see them; you can clear them in Settings.</li>
          <li>The communities you start or join, and whether you are an admin of one. What you post in a community is public, as every post is.</li>
          <li>If you switch on &ldquo;Let people who have my email address find me&rdquo;: a fingerprint of your address, kept only while it is on. When you look for friends, your phone sends fingerprints of the addresses you chose, never the addresses, and we keep nothing of what it sends.</li>
          <li>If you say &ldquo;I saw this too&rdquo; on a post: that you did, and, only if you let your phone work it out, how far you were from the post&apos;s place, in metres (again, your position is not sent). The post&apos;s reporter is told who said it; everyone else sees how many people did.</li>
          <li>If you appeal your post&apos;s label: what you wrote, and the decision on it. If you are a verifier, your decisions on posts are shown on them with your name, what you checked and your sources.</li>
          <li>On an event&apos;s page (every report of one incident): the events you start or add a report to; the notes you add to its card; the questions you ask and the answers you give, shown with your name; the requests you make for it to be covered and your offers to cover one, shown on the board with your name. If you mark yourself safe near a serious event, that you did: the people who follow you see it, and those you follow back are told.</li>
          <li>The events you follow, and when you last opened each one, so that its page can say what is new since then. Only you see what you follow.</li>
          <li>The kind of reporter you say you are, if you say (citizen reporter, professional journalist, news outlet): shown on your profile as you say it.</li>
          <li>Your record as your profile and your dashboard show it is counted from the above as it stands: how many reports, how many of those checked were verified, how often people said they saw what you reported, the corrections you marked, and posts a moderator took down. It is not stored apart, and it ranks nobody.</li>
          <li>Whether your account is an official one (a police force, a fire service, a council), as WePeep confirmed: shown on your posts.</li>
          <li>Your likes, what you repost, the evidence you marked as helpful, the people and places you follow, and the flags you raise.</li>
          <li>If you are on a news outlet&apos;s team: which outlet, your role, what you sent its editors, and what you published or edited in its name, which its editors can see. Readers see only the outlet. A post for an outlet is never anonymous, and its team cannot see which anonymous posts are the outlet&apos;s.</li>
          <li>Whether you let people save a copy of your footage (off unless you choose it). A copy is made when asked for and kept by nobody here. It carries your @name, its label when saved and a link back to your post. Nobody but you can save your anonymous posts, and nobody can save a post labelled False. Copies already saved stay with those who saved them.</li>
          <li>Your questions to the people near a place (&ldquo;What&apos;s happening?&rdquo;): public posts like any other, with your name and that place, and without a label.</li>
          <li>The community notes you write, and how you rate others. A note is public once people find it helpful; your name is not shown with it, and moderators can see who wrote it.</li>
          <li>The places you watch, to be told of reports from them. Only you see which they are. They are only the places you chose: WePeep does not use where you are for this.</li>
          <li>The posts you save, to find again, and the names of the folders you keep them in. Only you see them: nobody is told, and nothing anyone sees depends on them.</li>
          <li>The people, words and phrases you mute. Only you see them; nobody is told they were muted.</li>
          <li>The posts you turned notifications off for, and whose posts you asked to be told of (the bell on a profile). Only you see them; nobody is told.</li>
          <li>The language you chose for the app&apos;s words, if you chose one (Settings, Appearance). Otherwise the app follows the language your phone says it reads, and nothing is kept, not even a cookie.</li>
          <li>The searches you save, to be told of new posts they find: their words and, if you chose, your place, until you stop them. Only you see them.</li>
          <li>A tip you send to a news outlet: what you wrote and, only if you gave one, a way to reach you. Never who sent it, even when you are signed in: no account, address or device is kept with it. The outlet and its editors read it. It is not end-to-end encrypted: it travels by https, and our server can read it.</li>
          <li>How many times each post was opened, or each clip watched (two seconds on the screen), and how many times its card was seen in a feed (a second): numbers only, which its author sees under &ldquo;Insights&rdquo; (a clip&apos;s views are shown to everyone). Who looked is never kept, and an author&apos;s own looking is not counted.</li>
          <li>Whether your account is verified, and what WePeep confirmed it to be (&ldquo;Reporter at &hellip;&rdquo;): shown to everyone beside your name. Only an administrator gives it, once they have confirmed who runs the account; changing your display name takes it away.</li>
          <li>If you prove your link&apos;s website is yours (Settings, Profile): the record we gave you to add to it, and the website&apos;s name once we found the record there, shown to everyone: your link in green, and a line under &ldquo;About this account&rdquo;. We look for it only when you ask; changing your link takes that away.</li>
          <li>If you edit a post, its earlier wording is kept and stays public beside it, so that an edit never quietly changes what people answered. An edit you mark as a correction says so on the post, with your note.</li>
        </Points>
        <h3 className="pt-2 font-semibold">Notifications</h3>
        <Points>
          <li>What you are told about (a reply, a like, a repost or a quote of your post, a mention of you, a challenge, evidence on your claim, a new analysis, a new follower, a moderator&apos;s or a verifier&apos;s decision), who it was from, and whether you have seen it. Only you can see your notifications.</li>
          <li>If a post you liked, reposted, saved, sent in a message or said you saw is later corrected, or found disputed or false, you are told.</li>
          <li>Whether a post of yours shows injury, violence or death (you say so as you post, or later; a moderator may say so too): its pictures and videos are then covered until each person chooses to see them, and no picture of it goes with its link into other apps. Whether you have such pictures covered for you is your choice (Settings).</li>
          <li>Whether you asked to be told of new reports from the place you set as yours (Settings), how far around it (your place alone, or up to 25 km, measured from the place&apos;s centre), and so how many you were told of today (three at most); and whether you asked to be told when someone wants an event near your place covered. It uses only that place, never where you are.</li>
          <li>A post you schedule, as you wrote it, until its time: only you can see it before then, and nothing about it is told to anyone. Cancelled, it is deleted. It is in &ldquo;Download your data&rdquo;.</li>
          <li>Whether you said you are going to a gathering, or are interested: so that how many is shown, and so that, if you are going, you are reminded an hour before. Who answered is shown to nobody. It is in &ldquo;Download your data&rdquo;.</li>
          <li>Your answer to a poll, so that each person answers once and the answers can be counted. How many chose each answer is shown; who chose what is shown to nobody, the person who asked included. It is in &ldquo;Download your data&rdquo;, and goes when the poll&apos;s post, or your account, is deleted.</li>
          <li>A notice when your account is signed in to, when a new way of signing in is added to it, and when a copy of your data is downloaded. It says that it happened and when: nothing about the device or the connection is kept.</li>
          <li>If you turn on notifications on a phone (Settings): the address that phone&apos;s browser was given by its push service, and the two keys that make what we send readable on that phone alone. Nothing else about the phone is kept. It belongs to your sign-in on that phone: turning notifications off, signing out there, or signing out everywhere deletes it.</li>
          <li>A notification on your phone says who and what kind (&ldquo;Ana replied to your post&rdquo;, &ldquo;@ben sent you a message&rdquo;) and how many things are waiting for you. It never carries the words of a message.</li>
        </Points>
        <h3 className="pt-2 font-semibold">Private messages</h3>
        <Points>
          <li>The messages you send, with anything you share in them (a news article&apos;s address and headline, a post, or a photo), which earlier message one answers, who is in the conversation, a group&apos;s name, and when each person last read it.</li>
          <li>For each person in a conversation: whether they have accepted it or it is still a request to them, whether they declined it, whether they have muted it, and whether they deleted it from their own inbox (and when).</li>
          <li>A photo, a video, a voice message or a document (a PDF) sent in a message is stripped of its hidden details like any upload, and only the people in that conversation can open it. A message passed on with &ldquo;Forward&rdquo; says it was forwarded, never who wrote it first, and carries its own copy of any file. A voice message is recorded on your phone only while you record it, and nothing is sent until you send the message.</li>
          <li>Your choice of who may start a conversation with you, and who you have blocked.</li>
          <li>A place you share in a message (&ldquo;Location&rdquo;, only when you tap it, and your phone asks you first): where your phone said you were, to within about a metre, and its name in words. Only the people in the conversation see it, it goes when the message goes, and its map is fetched by our server, so your place is never sent to the map&apos;s provider.</li>
          <li>Your answer to a poll in a group conversation: everyone in the group sees who chose what. You can change it or take it back.</li>
          <li>Your reactions to messages (which emoji, on which message): the people in the conversation see how many chose each. If you change a message you sent (you can, for a quarter of an hour after sending it, unless it was reported), it says it was edited; the earlier words are not kept.</li>
          <li>If someone in a conversation turns on disappearing messages, the messages sent after that are deleted for everyone the chosen time after they were sent (24 hours, 7 days or 90 days), with their photos. A message that was reported is kept until a moderator has decided on it.</li>
          <li>While you type a message, the others in the conversation who have it open are told that you are typing, never what. That happens only between people who both show when they are active (Settings, &ldquo;Privacy&rdquo;), and nothing of it is stored.</li>
          <li>Messages are stored on our servers so that the people in the conversation can read them. They are not end-to-end encrypted.</li>
        </Points>
        <h3 className="pt-2 font-semibold">The camera, in the app</h3>
        <Points>
          <li>The app&apos;s camera icon opens its camera, so that a picture can be taken or a clip recorded at once. Your phone asks you first whether WePeep may use the camera and the microphone, and you can take that back in your phone&apos;s settings at any time.</li>
          <li>What the camera sees stays on your phone. Nothing is taken or recorded until you press the camera&apos;s button, and nothing is sent to us until you press Post. A picture or a recording you do not post is thrown away.</li>
          <li>A clip you post is a picture or a video like any other upload: everything below about files applies to it.</li>
        </Points>
        <h3 className="pt-2 font-semibold">Files you upload</h3>
        <Points>
          <li>Photos, video and PDF documents. Before a file is stored it is rewritten so that the details hidden inside it are removed: where it was taken (GPS), with which device, and any name embedded in it.</li>
          <li>The file as you sent it, and its original file name, are not kept. The one exception is a large file on its way, which arrives in pieces as you sent it, hidden details included. The pieces are deleted as soon as the file is whole; after {PARTS_KEPT_HOURS} hours if it never is; and at once if you use the panic button or delete your account.</li>
          <li>A fingerprint of what your posted pictures and videos look like: 64 bits for a picture, and for each second of a video&apos;s first two minutes, made from the published copy. It is used to find footage posted again by someone else, cannot be turned back into a picture, is not used to recognise anyone, and goes when the file goes. Your files are compared only with other people&apos;s, so your anonymous and public posts are not tied together. If it looks like an earlier post, a moderator looks at the two posts, and only if they decide it is the same footage does the later post say who posted it first.</li>
          <li>One thing is read from a photo before that: the time it says it was taken, because a report states when its footage was taken. It is shown with the post.</li>
          <li>
            If the file carries Content Credentials (a signature some cameras, phones and programs add, saying what made the file), they are checked before that too. We keep, and show with the post: whether the signature holds, the device or program that made the file, the company that signed it, whether it says it is a capture or made with AI, and the kinds of edit it records. We do not keep any name, position, serial number or picture those credentials hold. While checking them, our server contacts no one.
          </li>
          <li>The copy we publish may be signed with WePeep&apos;s own Content Credentials. They say what we did to the file (removed its hidden details, and blurred faces if you asked) and repeat the short record above. They name WePeep, not you.</li>
          <li>If you edit a picture in the app before posting it (words, a drawing, a filter, cropping or turning it), that happens on your phone and only the edited picture reaches us. We keep which kinds of edit you made, and say on the post, on its picture and in its Content Credentials that it was edited. The picture as it was before is not kept by us.</li>
          <li>If you blur faces in a photo, that happens in your browser. The unblurred photo never reaches us.</li>
          <li>
            If you blur faces in a video, the video reaches us unblurred, with the areas you marked, because a browser cannot re-make a whole video reliably. Our server makes the blurred copy, usually within a few minutes, and deletes the unblurred one as soon as the blurred one is stored. The unblurred video is never shown to anyone, and if it cannot be blurred it is deleted.
          </li>
          <li>So too if you trim a video or take off its sound: it reaches us whole, with what you chose, and our server makes the new copy and deletes the whole one as soon as it is stored. The whole video is never shown to anyone. Its post says it was trimmed, and how long the recording was.</li>
          <li>A file you uploaded but never posted is deleted after {UNPOSTED_UPLOAD_HOURS} hours.</li>
        </Points>
        <h3 className="pt-2 font-semibold">Reports written with no connection</h3>
        <Points>
          <li>If you publish a report, or write one on the &ldquo;You&apos;re offline&rdquo; page, while there is no connection, it is kept on your own device with the files you chose. We do not have it, and cannot see it, until it is sent.</li>
          <li>It is sent when WePeep is next open with a connection and you are signed in. Once it is published it is removed from the device; a line saying it was published stays for a few days.</li>
          <li>Until then its files are on your device as you chose them. A photo whose faces you blurred is kept blurred; other files still carry their hidden details (location, device), which are removed when they reach us, as with every upload. Anyone who can open your browser on that device could open them.</li>
          <li>A clip you take in the app is kept on your device in the same way, from the moment you press Post until it has been sent. With a connection that takes moments. One you keep as a draft stays on your device until you post it or delete it (with the picture as it was before your edits, if you edited it, so that you can change them).</li>
          <li>You can see and delete what is kept on the <Link href="/outbox" className="link">Drafts</Link> page, under Outbox. Clearing this site&apos;s data in your browser removes it too, for good.</li>
        </Points>
        <h3 className="pt-2 font-semibold">Kept on your phone only</h3>
        <Points>
          <li>The posts you open or watch, for {WATCHED_DAYS} days, so that your phone can tell you if one is later corrected, or found disputed or false. This list never leaves your phone: it asks us for every post corrected or found disputed or false lately, which is the same list for everyone, and compares the two itself. We never know what you watched.</li>
          <li>An app lock, if you set one: a fingerprint of your passcode that the passcode cannot be worked out from, and, if you unlock with your fingerprint or face, the name of a key your phone made for it. Your fingerprint or face is checked by your phone; neither it nor the key is ever sent to us.</li>
          <li>Your wellbeing choices, and how long the app was on your screen today, for its reminders. We never see how long you spend here.</li>
          <li>Your watch history: what you opened and watched there, with what each was called, listed for you under You. It is the same list as above, and it never leaves your phone.</li>
          <li>Clearing this site&apos;s data in your browser removes it, for good.</li>
        </Points>
        <h3 className="pt-2 font-semibold">Safety and protecting your sources</h3>
        <Points>
          <li><strong>A post you make as &ldquo;Anonymous source&rdquo;</strong> is kept with your account, like any other. Everyone else sees it without your name, picture or profile; it is left off your profile and out of your record; and what it sends people (a reply, a mention) does not say who. WePeep&apos;s moderators can see who posted it, and the law can require us to say.</li>
          <li><strong>A delay before your post&apos;s place is shown</strong>, if you choose one: the time it may be shown. Until then the post is on no map, in no place&apos;s list and on no event&apos;s page, and its place is not said.</li>
          <li><strong>The panic button</strong>: what you chose it to do. Used, it hides your posts of the last day (kept, not deleted: you can show them again), tells your emergency contacts, and signs you out everywhere, as you chose.</li>
          <li><strong>Emergency contacts</strong>: who they are (people on WePeep), and since when. Each is told when you add them, when you use the panic button, and when a check-in timer of yours runs out.</li>
          <li><strong>The check-in timer</strong>: when it is due, what you wrote about where you are going, and whether you checked in. If you do not, your emergency contacts are told, with what you wrote. Only they see it.</li>
          <li><strong>Who you restricted, your Limits</strong> and when they end, whether you approve comments first, and the words you hold. A comment held for your approval is kept, and seen only by you and its writer, until you approve it or decline it; declined, it is deleted.</li>
          <li><strong>Quiet hours</strong>: the hours, and your phone&apos;s time zone.</li>
          <li><strong>Your sign-ins</strong>: when each began and when it was last used, so that Settings can list them. Not the device, the browser or where you were.</li>
          <li><strong>A complaint about a post</strong> (&ldquo;Is it about you?&rdquo;): the name you gave, an email address to answer you at, what is wrong and, for a reply, the reply. Only moderators see the name and the email address. If a moderator publishes your reply, it is shown with the post, with the name you gave. Neither is ever shown to the post&apos;s reporter.</li>
          <li><strong>An evidence file</strong> of one of your posts is made when you ask for it and is not kept.</li>
        </Points>
        <h3 className="pt-2 font-semibold">Feedback you send us</h3>
        <Points>
          <li>What you write on the <Link href="/feedback" className="link">Feedback</Link> page, the kind of feedback you chose, the page you came from, and whether you wrote it in the app or on the website.</li>
          <li>If you are signed in, it is kept with your account, so we know who to ask if we need to know more. If you are not, it is kept with no name, and with your email address only if you gave one to be answered at.</li>
          <li>It is not published. It is read only by the people who run WePeep, not by moderators.</li>
        </Points>
        <h3 className="pt-2 font-semibold">Checks on what is posted</h3>
        <Points>
          <li>Each claim gets a badge worked out from the evidence attached to it, and an analysis written by an AI model. Both are stored with the claim, along with earlier versions of the analysis.</li>
          <li>Your profile shows a count of how the claims you made currently stand. It is a count, not a score of you.</li>
        </Points>
      </>
    ),
  },
  {
    id: "dont-collect",
    title: "What we don't collect",
    body: (
      <Points>
        <li>A password, your date of birth, or any payment details. WePeep is free.</li>
        <li>Your IP address or browser details: the site does not store them in its database. Cloudflare, which carries the traffic between you and the site, handles IP addresses as that traffic passes through it.</li>
        <li>One use is made of an address, and nothing is written down: to slow a program that asks for things by the hundred (sign-in links, the map, the suggestions made as you type, previews of links, translations, counting views), the server counts how many have been asked for from one connection in the last hour, when nobody is signed in on it. It counts under a key that cannot be turned back into the address, in its memory only, and the count is gone within the hour or when the server restarts.</li>
        {mapboxMaps ? (
          <li>Advertising or analytics data. The site itself loads no advertising, analytics or tracking scripts, and it does not record which pages you read. The one thing that comes from another company is the map (see &ldquo;Who we share it with&rdquo;).</li>
        ) : (
          <li>Advertising or analytics data. The site loads no scripts, fonts or trackers from any other company, and it does not record which pages you read.</li>
        )}
        <li>Your position, unless you press the button that shares it for a post. Finding the name of the town you are in (with &ldquo;Use my current location&rdquo;, or for a place box&apos;s suggestions) uses it rounded to about a kilometre, and keeps nothing.</li>
      </Points>
    ),
  },
  {
    id: "use",
    title: "How we use it",
    body: (
      <>
        <Points>
          <li><strong>To run WePeep</strong>: signing you in, publishing what you post, and showing each claim with its evidence (legal basis where the GDPR applies: our agreement with you, the Terms).</li>
          <li><strong>To help people judge what they read</strong>: working out badges, writing the fact-check, and ordering the feeds by evidence (our legitimate interest in a trustworthy service).</li>
          <li><strong>To keep it safe</strong>: limiting how fast posts, uploads, messages, likes, follows and flags can be made (and holding an account made today to less), refusing the same words posted or sent over and over, keeping a message from someone you do not follow as a request until you accept it, and acting on reports under the four published rules (our legitimate interest in a safe service). These checks count what was done; they do not judge what a post says.</li>
          <li><strong>To tell you about your own account</strong>: a notice when it is signed in to or changed, so that something you did not do is seen.</li>
          <li><strong>To send two kinds of email</strong>: the sign-in link you ask for, and, if you ask for it in Settings, the daily briefing, each with a link that stops it. Neither reports back to us when it is opened.</li>
        </Points>
        <p>We do not use your data for advertising, we do not sell it, and we do not “share” it for cross-context advertising as California law uses that word.</p>
      </>
    ),
  },
  {
    id: "who-sees",
    title: "Who can see what",
    body: (
      <Points>
        <li><strong>Public, to anyone, without an account:</strong> your username, display name, pronouns if you add them, bio and profile picture; when you joined and how often your display name and your username changed (&ldquo;About this account&rdquo;), and, for 30 days after you change your username, that links to the old one lead to you; your place, unless you choose not to show it, and, if you choose to say so, that you live there, on your reports from it; your cover picture, your links and the posts you pinned; your posts, clips, comments and replies, and the posts you reposted; your claims, their badges and analyses; evidence you attached, with your username beside it; how many follow you and how many people, places and hashtags you follow, and which, unless you keep those lists to yourself; your evidence record; and the lists of people you made public, with who is on them. If someone puts you on a public list, anyone can see that you are on it; you are not told, and a list never shows anyone&apos;s anonymous posts. A list you keep private is yours alone.</li>
        <li><strong>Shown to someone you are in a conversation with, only if you and they both allow it:</strong> that you have seen their message, and when you were last here. Never in a request you have not accepted: the sender is not told you have read it.</li>
        <li><strong>Public, without your username:</strong> a flag you raise saying a fact-check is wrong, with your reason and the moderator&apos;s decision.</li>
        <li><strong>Shown as a number only:</strong> likes, how many times a clip was watched, and “this evidence helped” marks. Who gave them is not shown.</li>
        <li><strong>Private messages</strong> are shown only to the people in the conversation. They are not public, they are not ranked or fact-checked, and they are not sent to the AI provider, except one message at a time when someone in the conversation taps Translate under it: then that message&apos;s words alone, and the translation is not kept. Moderators cannot open a conversation. If someone in it reports a message, the moderators see that one message (and its photo, if it has one), and nothing else of the conversation.</li>
        <li><strong>Shown without your name:</strong> a post you make as &ldquo;Anonymous source&rdquo;. Moderators can see who made it.</li>
        <li><strong>Public, if you can be found by a search:</strong> that you reported from a place lately, with your record, in that place&apos;s list of reporters. Anonymous posts are never counted there.</li>
        <li><strong>Not shown to other members:</strong> who you restricted, your emergency contacts (each knows only that they are one), your safety settings, your email address, the people and places you follow, who you have blocked, that you declined someone&apos;s request or muted or deleted a conversation, and that it was you who reported a post. Moderators see who reported a post while the report is open.</li>
        <li><strong>The person who runs WePeep</strong> has access to the database and so to everything stored in it, including email addresses.</li>
      </Points>
    ),
  },
  {
    id: "share",
    title: "Who we share it with",
    body: (
      <>
        <p>Only these receive personal data, and only what their job needs:</p>
        <Points>
          <li><strong>Our AI provider</strong> (Groq today; Anthropic if we switch to it) writes the fact-check. It receives the text of a claim, the post it is in, and the text of the evidence attached to it, including any post cited as evidence. It also receives the headline and text of a post, to tell which language it is in and to translate it for someone who asks (never who asked); and the sound of a video in a public post, to write its captions. It does not receive your email address or your account. Everything it receives is already public on the site, except a private message that someone in its conversation asked to have translated: then it receives that message&apos;s words alone, never who wrote or read it, and the translation is not kept.</li>
          <li><strong>An email delivery service</strong>, where signing in by an emailed link is offered: it receives your email address and the message, to deliver the link.</li>
          <li><strong>Google</strong>, if you choose to sign in with Google.</li>
          <li><strong>Apple</strong>, if you choose to sign in with Apple.</li>
          <li><strong>The push service of your phone&apos;s browser</strong> (Google&apos;s for Chrome and Android, Apple&apos;s for an iPhone, Mozilla&apos;s for Firefox, Microsoft&apos;s for Edge on Windows), only if you turn on notifications on that phone. It carries each notification to your phone, sealed so that it cannot read it, and it knows the address it gave your phone.</li>
          {mapboxMaps ? (
            <li>
              <strong>Mapbox</strong> draws the maps (on the Discover page, on a place&apos;s page, and for a place sent in a message). When you open one of those pages, your browser fetches the map from Mapbox, so Mapbox receives your IP address, details of your browser, this site&apos;s address, and the part of the map you look at, and handles them under <a href="https://www.mapbox.com/legal/privacy" className="link" target="_blank" rel="noopener noreferrer">Mapbox&apos;s Privacy Policy</a>. To count how often its maps are loaded, Mapbox also keeps a random identifier in your browser, which it replaces every day, and your browser sends it to Mapbox with a note of each map it loads (see the <Link href="/cookies#maps" className="link">Cookie Policy</Link>). Nothing else is sent to it: not who you are on WePeep, and not the news shown on the map, which WePeep draws on it in your browser.
            </li>
          ) : null}
          {phoneVerificationOn ? (
            <li><strong>Twilio</strong> sends the code when you confirm a phone number (Settings, Account), so it receives that number. WePeep keeps only a fingerprint of the number, to stop one phone confirming many accounts, and never the number itself.</li>
          ) : null}
          {turnstileOn ? (
            <li><strong>Cloudflare Turnstile</strong> checks that a person, not a program, asks for a sign-in link: the sign-in page loads it from Cloudflare, which looks at your browser (and may ask you to tick a box) and tells our server only whether you passed. It sets no cookie of ours.</li>
          ) : null}
          {holder ? (
            <li><strong>Supabase</strong> holds the database: everything on this page but the uploaded files, on its servers{holder.country ? ` in ${holder.country}` : ""}. It stores it for WePeep and does nothing else with it.</li>
          ) : null}
          <li><strong>Cloudflare</strong> carries the traffic between you and WePeep, so what you send and receive passes through it, with your IP address. {holder ? "The uploaded files are not held by a hosting or storage company: they are on a server run by the person who runs WePeep." : "The database and the uploaded files are not held by a hosting or storage company: they are on a server run by the person who runs WePeep."}</li>
        </Points>
        <p>
          When a link is attached as evidence, our server visits that address to read the page, so the site at that address sees a request from our server, not from you; and so it does when a post gives a link, to show it as a card with the page&apos;s own title, a line from it and its picture (a small copy, shown from our own site). To put a place on the map, our server sends its name (only its name: never who typed it) to OpenStreetMap&apos;s search service; to find your town when you use your location, or when a place box suggests the town you are in, it sends that position, rounded to about a kilometre and without anything about you; when you share an exact position for a post, it sends that position, to about ten metres and without anything about you, to name the street it is on (the post shows the position anyway). The newsroom reports in the feed, and the pictures that come with them, are fetched from news organisations and from GNews by our server in the same way, and the pictures are shown to you as small copies from our own site. Nothing about you is sent, and the publisher does not see that you looked.
        </p>
        <p>To show official warnings, closed roads and open shelters, our server asks the National Weather Service, the Minnesota Department of Transportation, FEMA and the US Geological Survey what they have published. They are told nothing about you: for the warnings at a place, only that place&apos;s position, rounded, and never where you are.</p>
        <p>To know where shelters, clinics and social facilities are, our server asks OpenStreetMap&apos;s Overpass service for those in an area about 11 kilometres across, when a post with an exact position is first made there, and keeps the list for 30 days. It sends only the edges of that area: never the position, the post or anything about you.</p>
        <p>We may also disclose information if the law requires it, or to protect someone&apos;s safety.</p>
      </>
    ),
  },
  {
    id: "keep",
    title: "How long we keep it",
    body: (
      <Points>
        <li>Your account and what you posted: until you delete the account, which removes it straight away (see below).</li>
        <li>A sign-in session: {SESSION_DAYS} days, or until you sign out. Expired sessions are deleted automatically.</li>
        <li>A sign-in link: it works once, for {SIGNIN_LINK_MINUTES} minutes, and is stored only as a one-way fingerprint. Used and expired links are deleted automatically.</li>
        <li>A file you uploaded but did not post: {UNPOSTED_UPLOAD_HOURS} hours.</li>
        <li>A notification you have seen: 90 days.</li>
        <li>A tip sent to a news outlet: {TIP_DAYS} days, or until the outlet deletes it.</li>
        <li>Feedback you sent: {HANDLED_FEEDBACK_KEPT_DAYS} days after it has been dealt with, and never more than {FEEDBACK_KEPT_DAYS} days. Deleting your account deletes the feedback you sent while signed in.</li>
        <li>A post you hide: until you show it again or delete it. A comment held for your approval: until you approve it or decline it (declined, it is deleted at once).</li>
        <li>A complaint about a post: with the post, and deleted with it.</li>
        <li>A post you delete: its words, claims, files and links go at once. If others replied to it, an empty place saying you deleted it stays, so their replies still make sense.</li>
        <li>Analyses of a claim, including earlier versions: kept with the claim, and deleted with it.</li>
        <li>A post removed by a moderator is no longer shown, but its text is kept with the record of the decision until its author&apos;s account is deleted.</li>
        <li>A private message: until you delete it, or delete your account, which deletes every message you sent. The other person&apos;s messages are theirs and stay until they delete them. Deleting a conversation from your inbox hides it from you at once; the other people in it keep theirs.</li>
        <li>A profile picture you replace or take off: deleted at once.</li>
        <li>Flags and moderation decisions are part of the public record. When an account is deleted, its posts and the flags it raised are deleted with it.</li>
        <li>Every day a copy is made of the database and of the pictures, videos and sound recordings kept with it, and of the database also before any update of the site that changes how it is stored, to put things right after a failure. A video waiting to have its faces blurred or to be trimmed is never copied. The copies are kept on the same server and deleted after {BACKUP_KEPT_DAYS} days, so what you delete is gone from them within {BACKUP_KEPT_DAYS} days.</li>
      </Points>
    ),
  },
  {
    id: "rights",
    title: "Your choices and rights",
    body: (
      <>
        <Points>
          <li><strong>See and correct</strong> your display name, bio, picture and place in Settings at any time.</li>
          <li>
            <strong>Delete your account</strong> from Settings (“Delete your account”). This permanently removes your account and what you made: your posts and replies and the discussion under them, your claims and their analyses, evidence you attached anywhere, your uploaded files, the private messages you sent, your likes, reposts, follows and flags. It cannot be undone. You can also ask us by email and we will do it for you.
          </li>
          <li><strong>Pause your account</strong> from Settings (&ldquo;Pause your account&rdquo;): your profile and posts are out of sight, and nobody finds you in a search, until you sign in again. Nothing is deleted, and we keep only when you paused it.</li>
          <li><strong>Get a copy of your data</strong> from Settings (&ldquo;Download your data&rdquo;): one file with everything we hold about you. Other people&apos;s posts, and the messages they sent you, are theirs and are not in it. Your account is told each time a copy is made. To ask us to restrict or stop a use of your data, email <ContactLink />. We answer within 30 days.</li>
          <li><strong>Control your messages</strong>: choose who may start a conversation with you; accept or decline a request from someone you do not follow; mute a conversation or delete it from your inbox; block a person; delete any message you sent; and choose whether others see that you have read a message, and when you were last here.</li>
          <li><strong>Control what is public and who reaches you</strong>: use a pseudonym, leave your place empty or keep it off your profile, keep to a town or neighbourhood, blur faces before you upload, keep yourself out of the search for people, and choose who may reply to your posts and mention you. (A claim you make can always be challenged with evidence.)</li>
          <li><strong>Control what you are told</strong>: switch kinds of notification off in Settings, and set quiet hours. Notices about your account itself, and moderators&apos; decisions about your posts and flags, are always sent; an emergency contact&apos;s alert comes through quiet hours.</li>
          <li><strong>Protect yourself and your sources</strong> (Settings, Safety): post as &ldquo;Anonymous source&rdquo;, delay when your post&apos;s place is shown, hide a post and show it again, use the panic button, choose emergency contacts, lock the app, approve comments first, restrict someone, turn on Limits, see where you are signed in and sign out of any of it, and download an evidence file of a post of yours.</li>
          <li><strong>Complain about a post that is about you</strong>, with or without an account, from the post (&ldquo;Is it about you?&rdquo;).</li>
          <li><strong>Challenge a fact-check</strong> you think is wrong, from the Breakdown itself. A person reviews it.</li>
        </Points>
        <p>These choices are open to everyone, wherever you live. If you are in the European Economic Area or the United Kingdom, you also have the right to complain to your data-protection authority. We will never treat you differently for using any of these rights.</p>
      </>
    ),
  },
  {
    id: "safety",
    title: "A note on reporting safely",
    body: (
      <p>
        Removing the hidden details from a file does not hide what the picture itself shows. A street sign, a landmark, a reflection or a voice can identify a place or a person. Look at your footage before you post it, and think about the people in it as well as yourself. See <Link href="/help#reporting" className="link">How it works</Link>.
      </p>
    ),
  },
  {
    id: "children",
    title: "Children and teens",
    body: (
      <>
        <p>WePeep is not directed at children under 13. We do not knowingly collect personal data from children under 13; if we learn that we have, we delete it. Someone who says they are under 13 when joining is turned away, and what they typed is not kept. If you think a child under 13 has an account, email <ContactLink />.</p>
        <p>We ask everyone for the month and year they were born, once, and show it to nobody. We do not keep the day.</p>
        <p>If you are under 17, a parent or guardian has to agree before your account can be used. For as long as they supervise you, they can see who you are on WePeep, how many minutes you use the app each day (we keep this for 8 days), and the limits they set. They cannot see your messages or anything else you do. Your account has the strongest privacy settings, which stay on: nobody finds you by searching, your place is not on your profile, only people you follow can reply to you or message you, your place on a post is held back 3 hours, and an exact position is never kept. Nothing is sent to your phone, and no video plays by itself. We show you no advertising based on what you do, and we do not sell your data.</p>
        <p>When you turn 17 your account is your own, what your parent could see ends, and the minutes counted are deleted. An account no parent or guardian agrees for within 30 days is deleted.</p>
      </>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <>
        <Points>
          <li>There are no passwords to leak: you sign in with a link sent to your email, or with Google or Apple.</li>
          <li>Your account is told when it is signed in to, and Settings can sign you out on every device at once.</li>
          <li>The sign-in cookie cannot be read by scripts, and on the live site it is only sent over HTTPS.</li>
          <li>Uploaded files are served in a way that stops a document from running scripts on the site.</li>
        </Points>
        <p>No system is perfectly secure. If a breach affects your data, we will tell you as the law requires.</p>
      </>
    ),
  },
  {
    id: "where",
    title: "Where data is kept",
    body: (
      <p>
        {holder?.country && DATA_LOCATION && holder.country !== DATA_LOCATION
          ? `WePeep's database is in ${holder.country}, and its uploaded files in ${DATA_LOCATION}. If you use it from elsewhere, your data is transferred to and stored in those countries.`
          : DATA_LOCATION
          ? `WePeep's servers are in ${DATA_LOCATION}. If you use it from elsewhere, your data is transferred to and stored in ${DATA_LOCATION}.`
          : `WePeep is run from the ${OPERATOR_COUNTRY}, and its data is held by the hosting provider that runs its servers. If you use WePeep from another country, your data is transferred to and stored in the country where those servers are.`}
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: <p>If we change this policy, we will update it here with a new effective date.</p>,
  },
  { id: "contact", title: "Contact", body: <p>Questions or requests about your data: <ContactLink />.</p> },
];

export default function PrivacyPage() {
  return (
    <Policy
      title="Privacy Policy"
      lead={<p>What WePeep collects when you use it, why, who else sees it, how long it is kept, and what you can do about it. It describes what the software actually does.</p>}
      glance={GLANCE}
      sections={sections}
    />
  );
}
