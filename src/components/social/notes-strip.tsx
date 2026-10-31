// Notes above the Inbox (lib/social/notes.ts): one's own, to leave or take away, then those of the people one follows
// who follow one back, each a tap away from a message to them.
import Link from "next/link";

import { setNoteAction } from "@/app/actions";
import { InlineAvatar } from "@/components/people/avatar";
import { ActionForm } from "@/components/shell/action-form";
import { NOTE_HOURS, NOTE_MAX, type ShownNote } from "@/lib/social/notes";

export function NotesStrip({ mine, others }: { mine: { note: string } | null; others: ShownNote[] }) {
  return (
    <section aria-label="Notes" className="mt-3" data-notes>
      <ul className="flex gap-3 overflow-x-auto px-1 pb-1">
        <li className="w-44 shrink-0">
          <details className="rounded-xl border border-rule bg-surface p-2 text-sm">
            <summary className="cursor-pointer list-none">
              <span className="block font-semibold">Your note</span>
              <span className={`block truncate ${mine ? "" : "text-ink-soft"}`}>{mine?.note ?? "Leave a note"}</span>
            </summary>
            <ActionForm action={setNoteAction} submitLabel="Leave it" submitClassName="button button-small" className="mt-2 space-y-1" resetOnSuccess={false}>
              <input name="note" required maxLength={NOTE_MAX} defaultValue={mine?.note ?? ""} placeholder="What's on your mind?" aria-label="Your note" className="field" />
            </ActionForm>
            {mine ? (
              <ActionForm action={setNoteAction} submitLabel="Take it away" submitClassName="button button-small button-quiet" resetOnSuccess={false}>
                <input type="hidden" name="remove" value="1" />
              </ActionForm>
            ) : null}
            <p className="hint mt-1">Up for {NOTE_HOURS} hours, for the people you follow who follow you back.</p>
          </details>
        </li>
        {others.map((one) => (
          <li key={one.userId} className="w-44 shrink-0">
            <Link href={`/messages/new?to=${encodeURIComponent(one.username)}`} className="block rounded-xl border border-rule bg-surface p-2 text-sm hover:border-rule-strong" aria-label={`${one.displayName || `@${one.username}`}'s note: ${one.note}. Answer in a message`}>
              <span className="flex min-w-0 items-center font-semibold"><InlineAvatar person={one} size={20} /><span className="truncate">{one.displayName || `@${one.username}`}</span></span>
              <span className="mt-1 block break-words">{one.note}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
