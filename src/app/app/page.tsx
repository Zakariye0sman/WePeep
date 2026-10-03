// Get the app: Prosophic installed on a phone or a computer. It is this site, with its own icon and its own window
// (APP.md); nothing is downloaded from an app store.
import type { Metadata } from "next";
import Link from "next/link";

import { InstallButton } from "@/components/app-install";

export const metadata: Metadata = { title: "Get the app" };

const STEPS: { device: string; steps: string[] }[] = [
  {
    device: "Android (Chrome)",
    steps: ["Tap Install Prosophic above, or open the browser menu (the three dots).", "Choose Install app, or Add to Home screen.", "Open Prosophic from its icon on your home screen."],
  },
  {
    device: "iPhone or iPad (Safari)",
    steps: ["Tap the Share button (the square with an arrow).", "Scroll down and choose Add to Home Screen.", "Tap Add. Open Prosophic from its icon on your home screen."],
  },
  {
    device: "Computer (Chrome or Edge)",
    steps: ["Click Install Prosophic above, or the install icon at the end of the address bar.", "Confirm. Prosophic opens in a window of its own, and is in your list of apps."],
  },
];

export default function GetTheAppPage() {
  return (
    <div className="max-w-2xl">
      <p className="kicker">The app</p>
      <h1 className="headline text-3xl">Get the Prosophic app</h1>
      <p className="mt-2 text-ink-soft">
        Put Prosophic on your home screen. It opens full screen like any other app, with its own icon, and you stay signed in. It is the same Prosophic, and there is nothing to download from a store.
      </p>

      <div className="mt-6">
        <InstallButton />
      </div>

      <h2 className="mt-8 font-semibold">What you get</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>An icon on your home screen, and Prosophic in a window of its own.</li>
        <li>Shortcuts from the icon (press and hold it): report something, News, Local, Messages.</li>
        <li>On Android: Share a link from your browser or another app straight into a new Prosophic post.</li>
        <li>A plain &ldquo;You&apos;re offline&rdquo; page when there is no connection, and it carries on when the connection is back.</li>
      </ul>

      <h2 className="mt-8 font-semibold">How to install it</h2>
      <div className="mt-3 space-y-4">
        {STEPS.map(({ device, steps }) => (
          <section key={device} className="card p-4" aria-label={device}>
            <h3 className="font-semibold">{device}</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              {steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </section>
        ))}
      </div>

      <p className="hint mt-6">
        To remove it, delete it like any other app. The app keeps the same things on your device as the site does, plus the &ldquo;You&apos;re offline&rdquo; page: see the <Link href="/cookies" className="link">Cookie Policy</Link>.
      </p>
    </div>
  );
}
