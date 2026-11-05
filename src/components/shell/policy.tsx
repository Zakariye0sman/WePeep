// The frame the three policy pages share: a title, when it took effect, the short version, a list of what is on the
// page, and the sections themselves. Left-aligned, plain, and readable on a phone.
import Link from "next/link";

import { CONTACT_EMAIL, effectiveDate } from "@/lib/site";

export type PolicySection = { id: string; title: string; body: React.ReactNode };

export function ContactLink() {
  return <a href={`mailto:${CONTACT_EMAIL}`} className="link">{CONTACT_EMAIL}</a>;
}

export function Policy({ title, lead, glance, sections }: { title: string; lead: React.ReactNode; glance: string[]; sections: PolicySection[] }) {
  return (
    <article className="max-w-3xl">
      <header>
        <h1 className="headline text-4xl">{title}</h1>
        <p className="mt-2 font-mono text-xs text-ink-soft">Effective {effectiveDate()}</p>
        <div className="mt-3 text-lg text-ink-soft">{lead}</div>
      </header>

      <section aria-labelledby="glance" className="card mt-6 p-4">
        <h2 id="glance" className="kicker">At a glance</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {glance.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      <nav aria-labelledby="on-this-page" className="mt-6">
        <h2 id="on-this-page" className="kicker">On this page</h2>
        <ol className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className="link font-normal">{section.title}</a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-8 space-y-8">
        {sections.map((section) => (
          <section key={section.id} aria-labelledby={section.id}>
            <h2 id={section.id} className="headline scroll-mt-24 text-2xl">{section.title}</h2>
            <div className="policy-body mt-3 space-y-3">{section.body}</div>
          </section>
        ))}
      </div>

      <p className="mt-10 border-t border-rule pt-4 text-sm text-ink-soft">
        See also: <Link href="/terms" className="link">Terms of Service</Link> · <Link href="/privacy" className="link">Privacy Policy</Link> · <Link href="/cookies" className="link">Cookie Policy</Link> · <Link href="/help#rules" className="link">Rules</Link>
      </p>
    </article>
  );
}

/** A bulleted list inside a policy section. */
export function Points({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-1 pl-5">{children}</ul>;
}
