"use client";

// Reporting a post: which of the four rules it breaks, or that it is false or misleading (which never takes it down:
// its claims are checked again, and a moderator may add context to it), and what a moderator should know. One form,
// wherever a post can be reported: on its own page, and beside a clip. `kind`: what it starts on.
import Link from "next/link";
import { useId } from "react";

import { flagAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { MISLEADING, MISLEADING_LABEL, REMOVAL_LABEL, REMOVAL_REASONS } from "@/lib/moderation/removal-reasons";

export function ReportForm({ postId, returnTo, kind }: { postId: string; returnTo: string; kind?: string }) {
  const id = useId();
  return (
    <ActionForm action={flagAction} submitLabel="Report" submitClassName="button button-small">
      <input type="hidden" name="postId" value={postId} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <label htmlFor={`${id}-kind`} className="label">What is wrong with it?</label>
      <select id={`${id}-kind`} name="kind" className="field" defaultValue={kind === MISLEADING ? MISLEADING : REMOVAL_REASONS[0]}>
        {REMOVAL_REASONS.map((reason) => (
          <option key={reason} value={reason}>{REMOVAL_LABEL[reason]}</option>
        ))}
        <option value={MISLEADING}>{MISLEADING_LABEL}</option>
      </select>
      <label htmlFor={`${id}-reason`} className="label mt-3">What should a moderator know?</label>
      <textarea id={`${id}-reason`} name="reason" required minLength={10} maxLength={1000} rows={3} className="field" />
      <p className="hint mt-1">
        The first four are the only reasons a post is removed. A post said to be false or misleading stays up: its claims are checked again at once, and a moderator may add context to it. You can also challenge a claim with evidence. <Link href="/rules" className="link">Rules</Link>
      </p>
    </ActionForm>
  );
}
