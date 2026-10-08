"use client";

// Reporting a post: which of the four rules it breaks, and what a moderator should know. One form, wherever a post
// can be reported: on its own page, and beside a clip in the feed.
import Link from "next/link";
import { useId } from "react";

import { flagAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { REMOVAL_LABEL, REMOVAL_REASONS } from "@/lib/removal-reasons";

export function ReportForm({ postId, returnTo }: { postId: string; returnTo: string }) {
  const id = useId();
  return (
    <ActionForm action={flagAction} submitLabel="Report" submitClassName="button button-small">
      <input type="hidden" name="postId" value={postId} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <label htmlFor={`${id}-kind`} className="label">Which rule does it break?</label>
      <select id={`${id}-kind`} name="kind" className="field">
        {REMOVAL_REASONS.map((reason) => (
          <option key={reason} value={reason}>{REMOVAL_LABEL[reason]}</option>
        ))}
      </select>
      <label htmlFor={`${id}-reason`} className="label mt-3">What should a moderator know?</label>
      <textarea id={`${id}-reason`} name="reason" required minLength={10} maxLength={1000} rows={3} className="field" />
      <p className="hint mt-1">
        These four are the only reasons a post is removed. If you think a claim is false, challenge it with evidence instead. <Link href="/rules" className="link">Rules</Link>
      </p>
    </ActionForm>
  );
}
