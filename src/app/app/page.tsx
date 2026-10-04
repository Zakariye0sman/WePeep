// Get the app: Prosophic installed on a phone. It is this site, with its own icon and its own screen (APP.md);
// nothing is downloaded from an app store. The app is made for phones for now: a computer is told so, and not offered it.
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import QRCode from "qrcode";

import { InstallButton } from "@/components/app-install";
import { phoneAddress } from "@/lib/app";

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
];

/** A code a phone's camera reads, for someone looking at this page on a computer: it opens this page on the phone. */
async function ScanWithYourPhone() {
  const asked = await headers();
  const host = asked.get("x-forwarded-host") ?? asked.get("host");
  const address = phoneAddress(process.env.AUTH_URL) ?? phoneAddress(host ? `${asked.get("x-forwarded-proto") ?? "http"}://${host}` : null);
  // (on a computer of its own, as in development, there is no address a phone could open)
  if (!address) return <p className="hint mt-2">Once Prosophic is online, a code to scan with your phone is shown here.</p>;
  const code = await QRCode.toString(address, { type: "svg", margin: 2, errorCorrectionLevel: "M" });
  return (
    <div className="mt-4 flex flex-wrap items-center gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- a picture drawn here from this page's own address */}
      <img src={`data:image/svg+xml;utf8,${encodeURIComponent(code)}`} alt={`A code that opens ${address} on your phone`} width={160} height={160} className="h-40 w-40 rounded-lg border border-rule bg-white" />
      <p className="max-w-xs text-sm">
        <strong className="font-semibold">Scan this with your phone&apos;s camera.</strong> It opens this page on your phone, where you can install the app.
        <span className="mt-1 block break-all font-mono text-xs text-ink-soft">{address}</span>
      </p>
    </div>
  );
}

export default function GetTheAppPage() {
  return (
    <div className="max-w-2xl">
      <p className="kicker">The app</p>
      <h1 className="headline text-3xl">Get the Prosophic app</h1>
      <p className="mt-2 text-ink-soft">
        Put Prosophic on your phone&apos;s home screen. It opens full screen like any other app, with its own icon, and you stay signed in. It is the same Prosophic, and there is nothing to download from a store.
      </p>

      <div className="mt-6">
        <InstallButton onAComputer={<ScanWithYourPhone />} />
      </div>

      <h2 className="mt-8 font-semibold">What you get</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>An icon on your home screen, and Prosophic on a screen of its own, with tabs along the bottom.</li>
        <li>Shortcuts from the icon (press and hold it): report something, News, Local, Messages.</li>
        <li>On Android: Share a link from your browser or another app straight into a new Prosophic post.</li>
        <li>Reporting with no connection: write a report where there is no signal, and it is kept on your phone and published when the connection is back.</li>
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
