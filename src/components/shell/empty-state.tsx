// Nothing to show yet, said as the apps people know say it (the owner, 6 November 2026: the look of other social apps,
// where it fits WePeop): a drawing in a round, then the line. In every feed (components/posts/post-card.tsx PostList),
// the Inbox, the notifications and a profile's clips.
import { RowIcon, type RowIconName } from "@/components/shell/row-icon";

export function EmptyState({ icon = "document", children }: { icon?: RowIconName; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center text-ink-soft" data-empty>
      <span className="mb-3 grid h-16 w-16 place-items-center rounded-full bg-surface text-ink" aria-hidden="true">
        <RowIcon name={icon} className="h-8 w-8" />
      </span>
      <div className="max-w-sm">{children}</div>
    </div>
  );
}
