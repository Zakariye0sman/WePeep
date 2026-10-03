import type { Metadata, Viewport } from "next";
import Link from "next/link";

import { CookieNotice } from "@/components/cookie-notice";
import { BackButton } from "@/components/back-button";
import { ExceptOn } from "@/components/except-on";
import { SiteHeader } from "@/components/site-header";
import { THEME_BOOT } from "@/components/theme-toggle";
import { unreadCount } from "@/lib/messages";
import { unreadNotificationCount } from "@/lib/notifications";
import { getViewer } from "@/lib/session";
import { CONTACT_EMAIL } from "@/lib/site";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Prosophic", template: "%s - Prosophic" },
  description: "Citizen journalism and debate where reach is earned by evidence. Every claim shows why it is rated the way it is.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f2e7",
  colorScheme: "light",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const viewer = await getViewer();
  const [unread, notices] = viewer ? await Promise.all([unreadCount(viewer.id), unreadNotificationCount(viewer.id)]) : [0, 0];
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="bg-paper text-ink antialiased">
        {/* (the sign-in pages have the logo and the form, and no bar above them) */}
        <ExceptOn prefixes={["/signin", "/welcome"]}>
          <SiteHeader viewer={viewer} unread={unread} notices={notices} />
        </ExceptOn>
        <main id="main" className="mx-auto max-w-6xl px-4 pb-24 pt-5">
          <BackButton />
          {children}
        </main>
        <footer className="border-t border-rule">
          <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-ink-soft">
            <nav aria-label="About Prosophic" className="flex flex-wrap gap-x-6 gap-y-2">
              <Link href="/how-it-works" className="hover:text-ink">How it works</Link>
              <Link href="/rules" className="hover:text-ink">Rules</Link>
              <Link href="/flags" className="hover:text-ink">Public record</Link>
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
      </body>
    </html>
  );
}
