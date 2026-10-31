// "What's happening?" (the owner's spec, 29 October 2026: "ask about sirens, helicopters or a crowd near you, and people
// nearby answer. This is one of the most-used features in local apps"). A question to the people near a place: it is
// posted there, not as a report, so it has no label and is not carried in Breaking; those who asked to hear from that
// place are told (lib/notifications/nearby.ts), and they answer under it. In the app only, as writing a post is.
import type { Metadata } from "next";

import { askAction } from "@/app/actions";
import { PlaceField } from "@/components/accounts/place-field";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/accounts/session";
import { knownPlaceNames } from "@/lib/places/home";
import { LIMITS } from "@/lib/posts/input";

export const metadata: Metadata = { title: "What's happening?" };
export const dynamic = "force-dynamic";

export default async function AskPage() {
  const viewer = await requireViewer("/ask");
  const [me, places] = await Promise.all([db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { name: true } } } }), knownPlaceNames()]);
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl">What&apos;s happening?</h1>
      <p className="mt-2 text-ink-soft">Heard sirens, or seen a helicopter or a crowd? Ask the people near you. It is a question, not a report: it has no label.</p>
      <ActionForm action={askAction} submitLabel="Ask" className="mt-4 space-y-4">
        <div>
          <label htmlFor="ask-question" className="label">Your question</label>
          <input id="ask-question" name="question" required maxLength={LIMITS.headline} placeholder="Why are there so many sirens on the high street?" className="field" />
        </div>
        <div>
          <label htmlFor="ask-details" className="label">Anything else? (optional)</label>
          <textarea id="ask-details" name="details" rows={3} maxLength={2000} className="field" />
        </div>
        <PlaceField id="ask-place" label="Where?" places={places} defaultValue={me?.homeLocation?.name ?? ""} hint="A town, city or neighbourhood: the people who asked to hear from it are told." />
        <p className="hint">If you are in danger, call the emergency services first.</p>
      </ActionForm>
    </div>
  );
}
