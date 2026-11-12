"use client";

// A file attached to a post being written: its name and how it stands, its description (for people who cannot see it:
// read out by screen readers, and shown under it on its post), and Remove.
import { useT } from "@/components/shell/language";
import { useState } from "react";

import { LIMITS } from "@/lib/posts/input";

/** `onDescribe` keeps the description and gives back why it could not, or null. */
export function FileRow({ name, status, description, describable, onDescribe, onRemove, held = false }: { name: string; status: string; description: string | null | undefined; describable: boolean; onDescribe: (text: string) => Promise<string | null>; onRemove: () => void; held?: boolean }) {
  const t = useT();
  const [writing, setWriting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function keep() {
    if (writing === null) return;
    setBusy(true);
    setProblem(null);
    const said = await onDescribe(writing.replace(/\s+/g, " ").trim());
    setBusy(false);
    if (said) return setProblem(said);
    setWriting(null);
  }

  return (
    <li className="rounded border border-rule bg-raised px-3 py-2" data-held-file={held ? "" : undefined} data-file-row>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate">
          {name}
          {status}
        </span>
        <span className="flex shrink-0 items-center gap-3 text-sm">
          {describable && writing === null ? <button type="button" className="button button-small button-quiet" onClick={() => setWriting(description ?? "")}>{description ? t("Change the description") : t("Describe")}</button> : null}
          <button type="button" className="button button-small button-quiet" onClick={onRemove}>{t("Remove")}</button>
        </span>
      </div>
      {writing !== null ? (
        <div className="mt-2 space-y-2">
          <label className="block">
            <span className="label">{t("Its description, for people who cannot see it")}</span>
            <textarea className="field" rows={2} maxLength={LIMITS.altText} value={writing} onChange={(event) => setWriting(event.target.value)} autoFocus />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="button button-small button-primary" onClick={() => void keep()} disabled={busy}>{busy ? t("Saving…") : t("Save")}</button>
            <button type="button" className="button button-small button-quiet" onClick={() => setWriting(null)} disabled={busy}>{t("Cancel")}</button>
          </div>
          {problem ? <p role="alert" className="error text-sm">{problem}</p> : null}
        </div>
      ) : description ? (
        <p className="mt-1 text-sm text-ink-soft">“{description}”</p>
      ) : null}
    </li>
  );
}
