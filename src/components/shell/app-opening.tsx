// What the installed app shows as it is opened (the owner, 10 October 2026: "when people open the mobile they should
// see the logo and then the name ... then fading away showing the app"; and 12 November 2026, with Peeper: "Splash screen:
// Peeper's eyes pop up over the bar, blink once, and the WePeep name fades in"): Peeper, WePeep's character and the
// app's icon, so the same as the phone's own opening screen showed, peeks up from behind its bar and blinks once; the
// name, in the owner's lettering, fades in under it; then all of it fades away over the app (about two seconds).
//
// It is on every page and shown only when the page has just been opened as the app: APP_BOOT (lib/site/app.ts) marks the
// page with data-opening before it is drawn, so it is there from the first moment, and the movement is CSS alone
// (globals.css: "The app's opening"), so nothing waits for a script. The name is a background the CSS gives it only
// while it is shown, so a browser tab never even fetches it. Never for someone whose device asks for less motion.
import { Peeper } from "@/components/peeper/peeper";
import { APP_NAME } from "@/lib/site/app";

export function AppOpening() {
  return (
    <div className="app-opening" aria-hidden="true">
      <div className="app-opening-inside">
        <Peeper size={208} blink={false} className="app-opening-peeper" />
        <span className="app-opening-name" title={APP_NAME} />
      </div>
    </div>
  );
}
