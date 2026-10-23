// What the installed app shows as it is opened (the owner, 10 October 2026: "when people open the mobile they should
// see the logo and then the name extending from the logo then fading away showing the app"; and 14 October 2026: one
// logo, "not a square logo then a circle logo"): the logo, already there as the phone's own opening screen showed it,
// settling into its place as the letters of the name come out of it and the whole name moves to the middle, then all
// of it fading away over the app. (The phone's opening screen is the logo alone on cream: the app's icons are cream,
// the same as that screen, so neither their square nor their circle shows: scripts/make-icons.ts.)
//
// It is on every page and shown only when the page has just been opened as the app: APP_BOOT (lib/site/app.ts) marks the
// page with data-opening before it is drawn, so it is there from the first moment, and the movement is CSS alone
// (globals.css: "The app's opening"), so nothing waits for a script. Its pictures are backgrounds that the CSS gives
// it only while it is shown, so a browser tab never even fetches them. The name is the one at the foot of the
// website, in its two parts (lib/site/wordmark.ts).
import type { CSSProperties } from "react";

import { WORDMARK } from "@/lib/site/wordmark";

const picture = (file: string) => `url("/${file}?v=${WORDMARK.version}")`;
const share = (fraction: number) => `${(fraction * 100).toFixed(2)}%`;

export function AppOpening() {
  return (
    <div className="app-opening" aria-hidden="true">
      <div
        className="app-opening-name"
        style={{ aspectRatio: `${WORDMARK.width} / ${WORDMARK.height}`, "--to-middle": share(0.5 - WORDMARK.markMiddle) } as CSSProperties}
      >
        <span className="app-opening-logo" style={{ width: share(WORDMARK.split), "--picture": picture("wordmark-mark.png") } as CSSProperties} />
        <span className="app-opening-letters" style={{ width: share(1 - WORDMARK.split) }}>
          <span style={{ "--picture": picture("wordmark-name.png") } as CSSProperties} />
        </span>
      </div>
    </div>
  );
}
