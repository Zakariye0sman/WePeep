import type { Metadata, Viewport } from "next";
import Link from "next/link";

import { SiteHeader } from "@/components/site-header";
import { THEME_BOOT } from "@/components/theme-toggle";
import { getViewer } from "@/lib/session";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Prosophic", template: "%s - Prosophic" },
  description: "Citizen journalism and debate where reach is earned by evidence. Every claim shows why it is rated the way it is.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f2e7" },
    { media: "(prefers-color-scheme: dark)", color: "#14120f" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const viewer = await getViewer();
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="bg-paper text-ink antialiased">
        <SiteHeader viewer={viewer} />
        <main id="main" className="mx-auto max-w-6xl px-4 pb-24 pt-5">
          {children}
        </main>
        <footer className="border-t border-rule">
          <nav aria-label="About Prosophic" className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-2 px-4 py-5 text-sm text-ink-soft">
            <Link href="/how-it-works" className="hover:text-ink">How it works</Link>
            <Link href="/rules" className="hover:text-ink">Rules</Link>
          </nav>
        </footer>
      </body>
    </html>
  );
}
