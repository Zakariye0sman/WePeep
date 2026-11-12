// Nothing to show yet, said as the apps people know say it (the owner, 6 November 2026): a drawing in a round, the line,
// and, where there is one, the next step, as a button. In every feed (components/posts/post-card.tsx PostList), the
// Inbox, the notifications, a profile, Saved, a post's replies, the lists of people.
//
// `peeper`: Peeper in that mood in place of the drawing (the owner, 12 November 2026: "no reports nearby (curious), all
// caught up (happy), no search results (confused), offline (sleepy)"). Only where it is asked for, so never on a serious
// screen (breaking news, an event, a post's page beside its label: lib/peeper.ts).
import Link from "next/link";

import { Peeper, type PeeperMood } from "@/components/peeper/peeper";
import { RowIcon, type RowIconName } from "@/components/shell/row-icon";

/** The next step from an empty screen. `acts`: something done in the app (writing, recording), not on the website. */
export type EmptyAction = { href: string; label: string; acts?: boolean };

export function EmptyState({ icon = "document", action = null, peeper, children }: { icon?: RowIconName; action?: EmptyAction | null; peeper?: PeeperMood; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center text-ink-soft" data-empty>
      {peeper ? (
        <Peeper mood={peeper} size={112} peek playful className="mb-4" />
      ) : (
        <span className="mb-3 grid h-16 w-16 place-items-center rounded-full bg-surface text-ink" aria-hidden="true">
          <RowIcon name={icon} className="h-8 w-8" />
        </span>
      )}
      <div className="max-w-sm">{children}</div>
      {action ? (
        <Link href={action.href} className="button button-primary mt-4" data-acts={action.acts || undefined}>
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}
