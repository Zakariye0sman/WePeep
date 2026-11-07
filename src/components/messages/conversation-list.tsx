// A person's conversations as a list to tap, the most recent first (lib/messages/index.ts): in the Inbox, and in Messages
// when they look for a word, or at their requests or what they archived. Someone shown in `active` is here now (a
// green dot on their picture, lib/messages/index.ts activeNow); unread conversations are in bold with how many are new.
import { serverT } from "@/lib/site/i18n-server";
import Link from "next/link";

import { Avatar } from "@/components/people/avatar";
import { SwipeToArchive } from "@/components/messages/swipes";
import { timeAgo } from "@/lib/site/format";
import type { ConversationSummary } from "@/lib/messages";

export async function ConversationList({ conversations, now, label, requests = false, active = new Set() }: { conversations: ConversationSummary[]; now: Date; label: string; requests?: boolean; active?: ReadonlySet<string> }) {
  const t = await serverT();
  return (
    <ul className="divide-y divide-rule border-b border-rule" aria-label={label}>
      {conversations.map((conversation) => {
        const bold = conversation.unread > 0 && !conversation.muted;
        const here = Boolean(conversation.other && active.has(conversation.other.id));
        return (
          <li key={conversation.id}>
            {/* (swiped to the left, archived, or back to the inbox: components/messages/swipes.tsx; not a request, which is answered) */}
            <SwipeToArchive conversationId={conversation.id} archived={conversation.archived} off={requests}>
            <Link href={`/messages/${conversation.id}`} className="flex items-center gap-3 px-1 py-3 hover:bg-surface">
              <span className="relative shrink-0">
                <Avatar person={conversation.other ?? { displayName: conversation.name }} size={48} />
                {here ? <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-paper bg-[#22c55e]" role="img" aria-label={t("Active now")} /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${bold ? "font-bold" : "font-semibold"}`}>
                  {conversation.isGroup ? <span className="mr-1 rounded bg-surface px-1 text-xs font-normal text-ink-soft">{t("Group")}</span> : null}
                  {conversation.name}
                  {conversation.pinned ? (
                    <svg viewBox="0 0 24 24" className="ml-1.5 inline h-3.5 w-3.5 align-[-1px] text-ink-soft" role="img" aria-label={t("Pinned")} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 17v5M5 17h14l-1.5-4.5V6a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v6.5z" /></svg>
                  ) : null}
                  {conversation.muted ? <span className="ml-2 text-xs font-normal text-ink-soft">{t("Muted")}</span> : null}
                </span>
                {conversation.found ? (
                  <span className="block truncate text-sm text-ink">“{conversation.found}”</span>
                ) : conversation.last ? (
                  <span className={`block truncate text-sm ${bold ? "text-ink" : "text-ink-soft"}`}>
                    {conversation.last.mine ? t("You: ") : ""}
                    {conversation.last.text}
                  </span>
                ) : here ? (
                  <span className="block text-sm text-ink-soft">{t("Active now")}</span>
                ) : null}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-ink-soft">
                {conversation.last ? <time dateTime={conversation.last.at}>{timeAgo(new Date(conversation.last.at), now)}</time> : null}
                {conversation.unread && !requests ? (
                  <span className={`rounded-full px-2 py-0.5 font-bold ${conversation.muted ? "bg-surface text-ink-soft" : "bg-brand text-on-brand"}`} aria-label={t("{count} new", { count: conversation.unread })}>{conversation.unread}</span>
                ) : null}
              </span>
            </Link>
            </SwipeToArchive>
          </li>
        );
      })}
    </ul>
  );
}
