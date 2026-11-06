// Screens that slide in and out as a phone app's do (the owner, 6 November 2026): a screen opened comes in from the
// right over the one left; going back (a back arrow or link, the phone's own back: "nav-back", and html[data-nav-back],
// components/shell/nav-direction.tsx) the other way. Moving between the tabs ("nav-tab": the app's tabs, the website's
// menu) does not slide, as it does not in the apps people know; nor does a feed's own tab, or a screen read again (the
// same screen: this is drawn afresh only for another one). The bar along the top and the tabs stay where they are: only
// what is under them moves (globals.css, "Screens that slide"). Nothing moves for a device that asks for less motion, nor
// in a browser that cannot do it.
import { ViewTransition } from "react";

const SLIDES = { "nav-tab": "none", "nav-back": "nav-back", default: "nav-slide" };

export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter={SLIDES} exit={SLIDES} default="none">
      {children}
    </ViewTransition>
  );
}
