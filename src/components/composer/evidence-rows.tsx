"use client";

// The evidence attached to one claim while a post is being written: links and uploaded files, each with what kind of
// evidence it is and what it shows.
import { useT } from "@/components/shell/language";
import { useRef, useState } from "react";

import { ACCEPTED_FILES, uploadFile } from "@/components/composer/upload";
import { EVIDENCE_TYPES, type EvidenceType } from "@/lib/claims/status";
import { EVIDENCE_TYPE_LABEL } from "@/lib/site/format";
import { ownPostId } from "@/lib/site/text";

export type EvidenceRow = {
  key: string;
  type: EvidenceType;
  url: string;
  title: string;
  note: string;
  /** An uploaded file, instead of a link. */
  media: { id: string; name: string } | null;
};

let made = 0;
export const newRow = (changes: Partial<EvidenceRow> = {}): EvidenceRow => ({ key: `row-${Date.now()}-${(made += 1)}`, type: "NEWS_ARTICLE", url: "", title: "", note: "", media: null, ...changes });

/** A row as the server expects it; null for a row left empty. */
export function rowAsInput(row: EvidenceRow, origin: string) {
  const common = { type: row.type, title: row.title.trim() || undefined, note: row.note.trim() || undefined };
  if (row.media) return { ...common, mediaId: row.media.id };
  const url = row.url.trim();
  if (!url) return null;
  const postId = ownPostId(url, origin);
  return postId ? { ...common, linkedPostId: postId } : { ...common, url };
}

export function EvidenceRows({ rows, onChange, idPrefix, noteLabel = "What does it show? (optional)" }: { rows: EvidenceRow[]; onChange: (rows: EvidenceRow[]) => void; idPrefix: string; noteLabel?: string }) {
  const t = useT();
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const change = (key: string, changes: Partial<EvidenceRow>) => onChange(rows.map((row) => (row.key === key ? { ...row, ...changes } : row)));

  async function upload(file: File) {
    setBusy(true);
    setProblem(null);
    try {
      const saved = await uploadFile(file, { name: file.name });
      onChange([...rows, newRow({ media: { id: saved.id, name: file.name }, type: saved.kind === "DOCUMENT" ? "PRIMARY_DOCUMENT" : "FOOTAGE" })]);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {rows.map((row, index) => {
        const id = `${idPrefix}-${row.key}`;
        return (
          <fieldset key={row.key} className="rounded-2xl bg-surface p-3">
            <legend className="px-1 text-sm font-semibold">Evidence {index + 1}</legend>
            {row.media ? (
              <p className="text-sm">{t("Uploaded file:")} <strong>{row.media.name}</strong>{t(". Its location and device details have been removed.")}</p>
            ) : (
              <div>
                <label htmlFor={`${id}-url`} className="label">{t("Link")}</label>
                <input id={`${id}-url`} type="url" inputMode="url" maxLength={2000} placeholder="https://" className="field" value={row.url} onChange={(event) => change(row.key, { url: event.target.value })} />
                <p className="hint mt-1">{t("A page, a document, or a post on WePeop.")}</p>
              </div>
            )}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-type`} className="label">{t("Kind of evidence")}</label>
                <select id={`${id}-type`} className="field" value={row.type} onChange={(event) => change(row.key, { type: event.target.value as EvidenceType })}>
                  {EVIDENCE_TYPES.map((type) => (
                    <option key={type} value={type}>{t(EVIDENCE_TYPE_LABEL[type])}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`${id}-title`} className="label">{t("Title (optional)")}</label>
                <input id={`${id}-title`} maxLength={200} className="field" value={row.title} onChange={(event) => change(row.key, { title: event.target.value })} />
              </div>
            </div>
            <div className="mt-3">
              <label htmlFor={`${id}-note`} className="label">{t(noteLabel)}</label>
              <textarea id={`${id}-note`} rows={2} maxLength={1000} className="field" value={row.note} onChange={(event) => change(row.key, { note: event.target.value })} />
            </div>
            <button type="button" className="button button-small button-quiet mt-2" onClick={() => onChange(rows.filter((other) => other.key !== row.key))}>
              {t("Remove this evidence")}
            </button>
          </fieldset>
        );
      })}
      {problem ? <p role="alert" className="error">{problem}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="button button-small" onClick={() => onChange([...rows, newRow()])}>{t("+ Add a link")}</button>
        <button type="button" className="button button-small" onClick={() => picker.current?.click()} disabled={busy}>
          {busy ? t("Uploading…") : t("+ Upload a file")}
        </button>
        <input
          ref={picker}
          type="file"
          accept={ACCEPTED_FILES}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(file);
          }}
        />
      </div>
    </div>
  );
}
