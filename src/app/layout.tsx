import type { Metadata, Viewport } from "next";
import Link from "next/link";

import { AppBanner } from "@/components/app-banner";
import { RegisterApp } from "@/components/app-install";
import { AppIntro } from "@/components/app-intro";
import { AppTabs } from "@/components/app-shell";
import { BackButton } from "@/components/back-button";
import { CookieNotice } from "@/components/cookie-notice";
import { ExceptOn } from "@/components/except-on";
import { OutboxRunner } from "@/components/outbox";
import { SiteHeader } from "@/components/site-header";
import { APP_BACKGROUND, APP_BOOT, APP_NAME } from "@/lib/app";
import { unreadCount } from "@/lib/messages";
import { unreadNotificationCount } from "@/lib/notifications";
import { getViewer } from "@/lib/session";
import { CONTACT_EMAIL, THEME_BOOT } from "@/lib/site";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Prosophic", template: "%s - Prosophic" },
  description: "Citizen journalism and debate where reach is earned by evidence. Every claim shows why it is rated the way it is.",
  applicationName: APP_NAME,
  // (an iPhone's home screen: opens in a window of its own, under this name. The manifest, src/app/manifest.ts, says
  // the same to every other device, and Next links it and the icons from every page.)
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: APP_BACKGROUND,
  colorScheme: "light",
  viewportFit: "cover",   // (the page reaches the edges of a phone's screen; globals.css keeps it clear of the notch)
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const viewer = await getViewer();
  const [unread, notices] = viewer ? await Promise.all([unreadCount(viewer.id), unreadNotificationCount(viewer.id)]) : [0, 0];
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Before anything is drawn: the chosen look (cream or dark), whether this is the installed app, and
            whether it is being opened for the first time (the introduction then covers the screen at once). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT + APP_BOOT }} />
      </head>
      {/* (suppressHydrationWarning: browser extensions, Grammarly for one, add attributes of their own to <body>
          before the page starts; they are not a fault in the page and must not be reported as one) */}
      <body className="bg-paper text-ink antialiased" suppressHydrationWarning>
        {/* The website leads to the app: a line saying so, on every page but the one it leads to and the steps of
            setting up an account. Not shown in the app itself. */}
        <ExceptOn prefixes={["/app", "/welcome"]}>
          <AppBanner />
        </ExceptOn>
        {/* (the sign-in pages have the logo and the form, and no bar above them) */}
        <ExceptOn prefixes={["/signin", "/welcome"]}>
          <SiteHeader viewer={viewer} unread={unread} notices={notices} />
        </ExceptOn>
        {/* Reports written with no connection: sent from here when there is one, and a line saying what is waiting. */}
        <OutboxRunner viewerId={viewer?.id ?? null} />
        {/* (in the app, room at the foot of every screen for the tabs) */}
        <main id="main" className="mx-auto max-w-6xl px-4 pb-24 pt-5 app:pb-32">
          <BackButton />
          {children}
        </main>
        {/* In the installed app: tabs here, and no website footer (its links are on the "You" screen). */}
        <ExceptOn prefixes={["/signin", "/welcome"]}>
          <AppTabs />
        </ExceptOn>
        <footer className="border-t border-rule app:hidden">
          <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-ink-soft">
            <nav aria-label="About Prosophic" className="flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/how-it-works" className="hover:text-ink">How it works</Link>
              <Link href="/rules" className="hover:text-ink">Rules</Link>
              <Link href="/flags" className="hover:text-ink">Public record</Link>
              <Link href="/app" className="hover:text-ink">Get the app</Link>
              <Link href="/feedback" className="hover:text-ink">Feedback</Link>
            </nav>
            <nav aria-label="Legal" className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/terms" className="hover:text-ink">Terms of Service</Link>
              <Link href="/privacy" className="hover:text-ink">Privacy Policy</Link>
              <Link href="/cookies" className="hover:text-ink">Cookie Policy</Link>
              <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-ink">Contact</a>
            </nav>
            <p className="mt-3">No ads. No trackers. Reach is earned by evidence.</p>
          </div>
        </footer>
        <CookieNotice />
        <RegisterApp />
        {/* The app's introduction: shown the first time the installed app is opened, and from "You" on request. */}
        <AppIntro />
      </body>
    </html>
  );
}
