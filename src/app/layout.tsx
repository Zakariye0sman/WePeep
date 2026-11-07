import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { AppOnlyGate } from "@/components/shell/app-only";
import { AppBadge } from "@/components/shell/app-badge";
import { AppOpening } from "@/components/shell/app-opening";
import { Interactions } from "@/components/shell/interactions";
import { RegisterApp } from "@/components/shell/app-install";
import { AppTabs } from "@/components/shell/app-shell";
import { BackButton } from "@/components/shell/back-button";
import { BootAgain } from "@/components/shell/boot-again";
import { CookieNotice } from "@/components/shell/cookie-notice";
import { ExceptOn } from "@/components/shell/except-on";
import { LiveRefresh } from "@/components/shell/live-updates";
import { ConnectionBar } from "@/components/shell/connection";
import { PushFollows } from "@/components/settings/push-follows";
import { Wordmark } from "@/components/shell/logo";
import { NavigationSkeleton } from "@/components/shell/navigation-skeleton";
import { OutboxRunner } from "@/components/composer/outbox";
import { PullToRefresh } from "@/components/shell/pull-to-refresh";
import { SiteHeader } from "@/components/shell/site-header";
import { SwipeBack } from "@/components/shell/swipe-back";
import { Toasts } from "@/components/shell/toasts";
import { WatchedChanges } from "@/components/posts/watched";
import { OfflineSaved } from "@/components/posts/offline-saved";
import { NavDirection } from "@/components/shell/nav-direction";
import { ViewerProvider } from "@/components/shell/signed-in";
import { APP_BACKGROUND, APP_BOOT, APP_NAME } from "@/lib/site/app";
import { db } from "@/lib/db";
import { pushPublicKey } from "@/lib/notifications/push";
import { unreadCount } from "@/lib/messages";
import { unreadNotificationCount } from "@/lib/notifications";
import { TeenTime } from "@/components/safety/teen-time";
import { getViewer } from "@/lib/accounts/session";
import { SHARE_PICTURE, siteBase } from "@/lib/site/share";
import { AppLock } from "@/components/safety/app-lock";
import { Wellbeing } from "@/components/safety/wellbeing";
import { CONTACT_EMAIL, LOCK_BOOT, TEXT_BOOT, THEME_BOOT } from "@/lib/site";

import "./globals.css";
import { LanguageProvider } from "@/components/shell/language";
import { currentLang } from "@/lib/site/i18n-server";

export const metadata: Metadata = {
  title: { default: "WePeop", template: "%s - WePeop" },
  description: "Citizen journalism where reach is earned by evidence. Every claim shows why it is rated the way it is.",
  applicationName: APP_NAME,
  // (an iPhone's home screen: opens in a window of its own, under this name. The manifest, src/app/manifest.ts, says
  // the same to every other device, and Next links it and the icons from every page.)
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
  // (a link to any page, pasted into another app, comes with a title and a picture: pages with their own say so,
  // lib/site/share.ts)
  metadataBase: siteBase(),
  openGraph: { siteName: APP_NAME, type: "website", images: [SHARE_PICTURE] },
  twitter: { card: "summary" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: APP_BACKGROUND,
  colorScheme: "light",
  viewportFit: "cover",   // (the page reaches the edges of a phone's screen; globals.css keeps it clear of the notch)
};

/** Before anything is drawn: the app lock, the chosen look and text size, and whether this is the installed app. */
const BOOT = LOCK_BOOT + THEME_BOOT + TEXT_BOOT + APP_BOOT;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const viewer = await getViewer();
  const [unread, notices] = viewer ? await Promise.all([unreadCount(viewer.id), unreadNotificationCount(viewer.id)]) : [0, 0];
  // (the people the reader muted or blocked: a post of theirs quoted in another is not shown, components/posts/quoted-post.tsx)
  const quiet = viewer
    ? [...(await db.mute.findMany({ where: { muterId: viewer.id }, select: { mutedId: true } })).map((row) => row.mutedId), ...(await db.block.findMany({ where: { blockerId: viewer.id }, select: { blockedId: true } })).map((row) => row.blockedId)]
    : [];
  // (whether they have pictures and videos that show injury, violence or death covered: components/posts/sensitive-cover.tsx)
  const coverSensitive = viewer ? (await db.user.findUnique({ where: { id: viewer.id }, select: { coverSensitive: true } }))?.coverSensitive !== false : true;
  // (this page's own mark, without which the browser runs no script on it: src/proxy.ts)
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  // (the language the app's words are in: the one chosen, or the phone's, lib/site/i18n.ts)
  const lang = await currentLang();
  return (
    <html lang={lang} data-teen={viewer?.teen ? "1" : undefined} suppressHydrationWarning>
      <head>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      {/* (suppressHydrationWarning: browser extensions, Grammarly for one, add attributes of their own to <body>
          before the page starts; they are not a fault in the page and must not be reported as one) */}
      <body className="bg-paper text-ink antialiased" suppressHydrationWarning>
        {/* (a page that calls notFound() or fails reaches the browser without that script) */}
        <BootAgain script={BOOT} nonce={nonce} />
        <LanguageProvider lang={lang}>
        <ViewerProvider viewer={viewer ? { id: viewer.id, username: viewer.username ?? null, quiet, coverSensitive, teen: viewer.teen === true } : null}>
        {/* (a teen's time, and the limits their parent set: lib/accounts/teens.ts) */}
        {viewer?.teen ? <TeenTime /> : null}
        {/* As the installed app is opened: the logo and the name, over everything, for a moment (it shows nothing anywhere else). */}
        <AppOpening />
        {/* (a toggle pops as it is pressed: components/shell/interactions.tsx) */}
        <Interactions />
        {/* (pulled down from its top, a screen of the app is read again) */}
        <PullToRefresh />
        {/* (no connection, and back again: a bar along the top; components/shell/connection.tsx) */}
        <ConnectionBar />
        {/* (the number of things waiting, on the app's icon) */}
        <AppBadge count={unread + notices} />
        {/* (the sign-in pages have the logo and the form, and no bar above them) */}
        <ExceptOn prefixes={["/signin", "/welcome"]}>
          <SiteHeader viewer={viewer} />
        </ExceptOn>
        {/* Reports written with no connection: sent from here when there is one, and a line saying what is waiting. */}
        <OutboxRunner viewerId={viewer?.id ?? null} />
        {/* A message, a request, a notification: the page a signed-in person has open shows it as it happens. */}
        {viewer ? <LiveRefresh /> : null}
        {/* (this phone's notifications go to the account in use: components/settings/push-follows.tsx) */}
        {viewer && pushPublicKey() ? <PushFollows userId={viewer.id} /> : null}
        {/* (in the app, room at the foot of every screen for the tabs) */}
        <main id="main" className="mx-auto max-w-6xl px-4 pb-24 pt-5 app:pb-32">
          <BackButton />
          {/* (a page that is for acting, not reading, is shown in the app only: the website says where it is) */}
          <AppOnlyGate>{children}</AppOnlyGate>
        </main>
        {/* (a link tapped: shapes of the next screen until it comes; on an iPhone, back with a swipe from the edge) */}
        <Suspense fallback={null}>
          <NavigationSkeleton />
        </Suspense>
        <SwipeBack />
        {/* In the installed app: tabs here, and no website footer (its links are on the "You" screen). The Inbox tab says
            how many messages and notifications wait; "You" is their picture. */}
        <ExceptOn prefixes={["/signin", "/welcome"]}>
          <AppTabs waiting={unread + notices} me={viewer ? { avatarId: viewer.avatarId ?? null, username: viewer.username ?? null, displayName: viewer.displayName ?? null } : null} />
        </ExceptOn>
        <footer className="border-t border-rule app:hidden">
          <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-ink-soft">
            <nav aria-label="About WePeop" className="flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/help" className="hover:text-ink">Help</Link>
              <Link href="/transparency" className="hover:text-ink">Transparency</Link>
            </nav>
            <nav aria-label="Legal" className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/terms" className="hover:text-ink">Terms of Service</Link>
              <Link href="/privacy" className="hover:text-ink">Privacy Policy</Link>
              <Link href="/cookies" className="hover:text-ink">Cookie Policy</Link>
              <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-ink">Contact</a>
            </nav>
            <p className="mt-3">Reach is earned by evidence.</p>
            {/* (the name, at the very foot: the logo's "We", then the rest of it typed) */}
            <Wordmark className="mt-8 text-5xl sm:text-6xl" />
          </div>
        </footer>
        <CookieNotice />
        {/* (a line after something is done, with Undo where it can be taken back: components/shell/toasts.tsx) */}
        <Toasts />
        {/* (posts watched on this phone that were corrected, disputed or rated false since: components/posts/watched.tsx) */}
        <WatchedChanges />
        {/* (copies of the posts they saved, to read with no connection: components/posts/offline-saved.tsx) */}
        <OfflineSaved />
        {/* (which way the screens slide: app/template.tsx) */}
        <NavDirection />
        <RegisterApp />
        {/* (this phone's own lock, and its reminders to take a break: components/safety/) */}
        <AppLock />
        <Wellbeing />
        </ViewerProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
