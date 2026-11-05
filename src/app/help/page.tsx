// Help (the owner, 5 November 2026, from the review of what the app had twice over: "Explanations spread over six places:
// /learn, /how-it-works, /rules, and the onboarding steps on labels and safety ... One Help page"): how WePeop works,
// with how its labels work; staying safe; how to report; and the rules, on one page (components/help). The old pages'
// addresses come here (next.config.ts), and their own anchors (#labels, #ranking, #process ...) still work.
import type { Metadata } from "next";

import { HowItWorks } from "@/components/help/how-it-works";
import { HowToReport } from "@/components/help/how-to-report";
import { Rules } from "@/components/help/rules";
import { StayingSafe } from "@/components/help/staying-safe";

export const metadata: Metadata = { title: "Help", description: "How WePeop works and how its labels work, staying safe, how to report, and the rules." };

const PARTS = [
  ["how-it-works", "How it works"],
  ["labels", "Labels"],
  ["staying-safe", "Staying safe"],
  ["how-to-report", "How to report"],
  ["rules", "Rules"],
] as const;

export default function HelpPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="headline text-4xl">Help</h1>
      <nav aria-label="On this page" className="mt-4 flex flex-wrap gap-2">
        {PARTS.map(([id, name]) => (
          <a key={id} href={`#${id}`} className="rounded-full border border-rule bg-raised px-3 py-1 text-sm hover:border-rule-strong">{name}</a>
        ))}
      </nav>
      <section id="how-it-works" className="mt-10 scroll-mt-20"><HowItWorks /></section>
      <section id="staying-safe" className="mt-14 scroll-mt-20"><StayingSafe /></section>
      <section id="how-to-report" className="mt-14 scroll-mt-20"><HowToReport /></section>
      <section id="rules" className="mt-14 scroll-mt-20"><Rules /></section>
    </div>
  );
}
