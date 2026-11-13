// The Cookie Policy: every cookie the site sets and everything it keeps in the browser, by name. The sign-in cookies
// are set by Auth.js (src/auth.ts); the two browser-storage keys are in lib/site/index.ts.
import type { Metadata } from "next";

import { ContactLink, Points, Policy, type PolicySection } from "@/components/shell/policy";
import { OUTBOX_DB, OUTBOX_OWNER_KEY } from "@/lib/outbox/logic";
import { AUTOPLAY_KEY, CALM_KEY, COMPACT_KEY, HIDE_COUNTS_KEY, PENDING_MESSAGES_KEY, TAB_PLACES_KEY, TAPS_KEY, SAVED_CACHE, CAMERA_TIPS_KEY, CAPTIONS_KEY, LOW_DATA_KEY, TIP_KEY, COOKIE_NOTICE_KEY, HAPTICS_KEY, LOCK_KEY, PANIC_WIPE_KEY, READING_SIZE_KEY, SEARCHES_KEY, SESSION_DAYS, TEXT_SIZE_KEY, THEME_KEY, TOO_YOUNG_COOKIE, UNLOCKED_KEY, WATCHED_KEYS, WELLBEING_KEY, WELLBEING_TODAY_KEY } from "@/lib/site";
import { turnstileOn } from "@/lib/accounts/turnstile";
import { mapboxMaps } from "@/lib/places/map-provider";
import { OPENING_KEY } from "@/lib/site/app";

export const metadata: Metadata = { title: "Cookie Policy", description: "Every cookie WePeep sets and everything it keeps in your browser." };

const GLANCE = [
  "Cookies are used for one thing: signing you in.",
  "If you only read, and never sign in, no cookie is set at all.",
  "Two of your own choices are remembered in your browser.",
  ...(mapboxMaps ? ["Mapbox, which draws the maps, keeps a note in your browser to count the maps it loads."] : []),
  ...(turnstileOn ? ["On the sign-in page, Cloudflare's check that you are a person may keep what it needs in your browser while it checks."] : []),
];

function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-rule-strong">
            {head.map((cell) => (
              <th key={cell} scope="col" className="py-2 pr-4 font-semibold">{cell}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-rule align-top">
              {row.map((cell, column) => (
                <td key={column} className="py-2 pr-4">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Name = ({ children }: { children: React.ReactNode }) => <code className="font-mono text-xs">{children}</code>;

const sections: PolicySection[] = [
  {
    id: "cookies",
    title: "The cookies",
    body: (
      <>
        <p>All of them belong to signing in. None can be read by another website, and none is used to follow you around.</p>
        <Table
          head={["Name", "What it is for", "How long"]}
          rows={[
            [<Name key="n">authjs.session-token</Name>, "Keeps you signed in. It holds a random token that identifies your session and cannot be read by scripts.", `${SESSION_DAYS} days, or until you sign out`],
            [<Name key="n">wepeop.accounts</Name>, "Only when more than one account is signed in on the same phone: keeps the others signed in, so you can switch between them. It holds their sign-in tokens and cannot be read by scripts.", `${SESSION_DAYS} days at most, or until you sign out of them`],
            [<Name key="n">wepeop.passkey</Name>, "Only when you sign in with a passkey or add one: ties your phone's answer to the question it was asked. It holds a random number.", "5 minutes"],
            [<Name key="n">{TOO_YOUNG_COOKIE}</Name>, "Only for someone too young to join: stops the form being tried again. It says nothing about who they are.", "1 day"],
            [<Name key="n">authjs.csrf-token</Name>, "Protects the sign-in and sign-out forms from being submitted by another website. Set when you ask for a sign-in link.", "Until you close the browser"],
            [<Name key="n">authjs.callback-url</Name>, "Remembers which page to bring you back to after you sign in.", "Until you close the browser"],
            [
              <span key="n"><Name>authjs.state</Name>, <Name>authjs.pkce.code_verifier</Name>, <Name>authjs.nonce</Name></span>,
              "Only if you sign in with Google or Apple: they make sure the answer that comes back belongs to the sign-in you started.",
              "15 minutes",
            ],
          ]}
        />
        <p>On the live site these names begin with <Name>__Secure-</Name> or <Name>__Host-</Name>, which tells your browser to send them only over HTTPS.</p>
      </>
    ),
  },
  {
    id: "browser",
    title: "What is kept in your browser",
    body: (
      <>
        <p>A few things are remembered in your browser&apos;s own storage, so they are still there next time. They stay on your device and are never sent to us.</p>
        <Table
          head={["Name", "What it remembers"]}
          rows={[
            [<Name key="n">{THEME_KEY}</Name>, "Whether you chose the dark look or the light one, with the button at the top of the page."],
            [<Name key="n">{HAPTICS_KEY}</Name>, "In the app on a phone that can vibrate: whether you switched off the small taps it gives as you use it (Settings, Appearance)."],
            [<Name key="n">{SEARCHES_KEY}</Name>, "Your last eight searches, shown under the search box to search again. Clear them there."],
            [<Name key="n">{TEXT_SIZE_KEY}</Name>, "The text size you chose (Settings, Appearance)."],
            [<Name key="n">{AUTOPLAY_KEY}</Name>, "That you switched off videos playing by themselves (Settings, Wellbeing)."],
            [<Name key="n">{CALM_KEY}</Name>, "That you turned Calm mode on (Settings, Wellbeing)."],
            [<Name key="n">{COMPACT_KEY}</Name>, "That you chose the compact feed, headlines only (Settings, Content and feed)."],
            [<Name key="n">{HIDE_COUNTS_KEY}</Name>, "That you chose to hide like and follower counts (Settings, Wellbeing)."],
            [<Name key="n">{TAPS_KEY}</Name>, "Likes, \"I saw this too\" and follows you tapped with no connection, and when, until they are sent."],
            [<Name key="n">{PENDING_MESSAGES_KEY}</Name>, "Messages you wrote with no connection, until they are sent."],
            [<Name key="n">{LOW_DATA_KEY}</Name>, "That you chose to use less data (Settings, Wellbeing)."],
            [<Name key="n">{TIP_KEY}</Name>, "The day you put away a tip on Home, so it is not shown again that day."],
            [<Name key="n">{CAPTIONS_KEY}</Name>, "That you switched off the captions and labels reporters put on their videos (Settings, Appearance, or a clip's menu)."],
            [<Name key="n">{CAMERA_TIPS_KEY}</Name>, "That you switched off the tips the camera shows while it records (Settings, Appearance)."],
            [<Name key="n">{READING_SIZE_KEY}</Name>, "The size of the words you chose in reading mode on a post."],
            [<Name key="n">{SAVED_CACHE}</Name>, "Copies of the latest posts you saved (their pages, styles and pictures), kept by the app on this device so that you can read them with no connection. Only public posts you saved; taken out when you unsave one, when it is taken down, and when you sign out."],
            [<Name key="n">{WATCHED_KEYS.join(", ")}</Name>, "The posts you opened or watched on this device in the last 60 days and what they were called (your Watch history), when it last asked us which posts were corrected or found disputed or false, and the ones among them that were, so that it can tell you. WePeep never sees the list."],
            [<Name key="n">{LOCK_KEY}</Name>, "If you set an app lock (Settings, Safety): a fingerprint of your passcode, made so that the passcode cannot be worked out from it, and, if you chose to unlock with your fingerprint or face, the name of the key your phone made for that (the key itself never leaves your phone)."],
            [<Name key="n">{PANIC_WIPE_KEY}</Name>, "That you chose for the panic button to clear this phone too (Settings, Safety)."],
            [<Name key="n">{WELLBEING_KEY}, {WELLBEING_TODAY_KEY}</Name>, "Your wellbeing choices (a daily limit, break reminders, the check-in after a lot of hard news), and how long the app was on your screen today, for them. WePeep never sees how long you spend here."],
            [<Name key="n">{COOKIE_NOTICE_KEY}</Name>, "That you have read the notice about cookies, so it is not shown again."],
            [<Name key="n">{OUTBOX_OWNER_KEY}</Name>, "While you are signed in: which account is signed in on this device, so that a report you write with no connection is kept under your name. Removed when you sign out."],
          ]}
        />
        <p>
          <strong>Clips on their way, and reports written with no connection,</strong> are kept on your device too (in the browser&apos;s database, under <Name>{OUTBOX_DB}</Name>), with their files, until they are published or you delete them. A clip is there from the moment you press Post until it has been sent, or, kept as a draft, until you post it or delete it; a new post you write in the editor, as you write it, until you publish it or delete it; and a written report when there is no connection as you publish it. You can see and delete what is there on the <a href="/outbox" className="link">On this device</a> page.
        </p>
        <p>
          The app installed on a computer notes one more thing, until its window is closed (<Name>wepeop.sized</Name>): that the window has been given a phone&apos;s shape, so that it is not resized again. And the app notes, until it is closed, how far down each of its tabs you had scrolled (<Name>{TAB_PLACES_KEY}</Name>), to take you back there.
        </p>
        <p>
          And the app, wherever it is installed, notes until it is closed (<Name>{OPENING_KEY}</Name>) that it has shown its name as it opened, so that the name is shown once each time the app is opened and not at every page; with an app lock, when it was last unlocked or left (<Name>{UNLOCKED_KEY}</Name>), so that it locks again after a minute away.
        </p>
        <p>
          One page is also kept: the &ldquo;You&apos;re offline&rdquo; page, so that it can be shown when there is no connection. A small program your browser keeps for this site (a service worker) does that, and, if you turn on notifications on a phone, shows them, and the number of things waiting for you on the app&apos;s icon. It stores no posts, no messages and no pictures, and nothing about you. Your browser itself keeps the address its push service gave it for those notifications, until you turn them off.
        </p>
      </>
    ),
  },
  // (only while the maps are Mapbox's: what Mapbox keeps in the reader's browser, read from mapbox-gl itself)
  ...(mapboxMaps
    ? [
        {
          id: "maps",
          title: "The maps",
          body: (
            <>
              <p>
                The maps are Mapbox&apos;s, fetched from Mapbox by your browser when you open a page with a map. They set no cookie, but Mapbox keeps three things in your browser&apos;s storage for this site, under names that begin <Name>mapbox.eventData</Name>: a random identifier, which it replaces every day; when it made it; and when it last counted a visit, with the name of WePeep&apos;s account at Mapbox. Your browser sends the identifier to Mapbox with a note of each map it loads, which is how Mapbox counts the maps it draws for WePeep. It is not used by WePeep, and it says nothing about who you are on WePeep.
              </p>
              <p>What your browser sends Mapbox is handled under <a href="https://www.mapbox.com/legal/privacy" className="link" target="_blank" rel="noopener noreferrer">Mapbox&apos;s Privacy Policy</a>.</p>
            </>
          ),
        },
      ]
    : []),
  {
    id: "notice",
    title: "The notice about cookies",
    body: (
      <>
        <p>The first time you visit, a short notice at the bottom of the page tells you what is on this page. It has one button, “OK”, which closes it.</p>
        <p>
          {mapboxMaps
            ? "It does not ask you to accept or refuse anything. The sign-in cookies are strictly necessary for a service you asked to use, and WePeep sets nothing for tracking, advertising or analytics. The one thing kept by another company is Mapbox's note for counting the maps it loads, described above."
            : "It does not ask you to accept or refuse anything, because there is nothing optional to refuse: consent is needed for cookies that are not essential, such as tracking, advertising and third-party analytics, and WePeep uses none. The sign-in cookies are strictly necessary for a service you asked to use. If that ever changes, we will ask first."}
        </p>
      </>
    ),
  },
  {
    id: "clearing",
    title: "Clearing them",
    body: (
      <Points>
        <li>Signing out removes the sign-in cookie.</li>
        <li>You can remove everything WePeep keeps in your browser at any time by clearing this site&apos;s data in your browser&apos;s settings. You will be signed out, the look will go back to light, and the notice will be shown again.</li>
        <li>If you block cookies for this site you can still read everything, but you cannot sign in.</li>
      </Points>
    ),
  },
  { id: "contact", title: "Contact", body: <p>Questions: <ContactLink />.</p> },
];

export default function CookiesPage() {
  return <Policy title="Cookie Policy" lead={<p>WePeep uses a few cookies to sign you in, and keeps a few things in your own browser. This page lists all of them.</p>} glance={GLANCE} sections={sections} />;
}
