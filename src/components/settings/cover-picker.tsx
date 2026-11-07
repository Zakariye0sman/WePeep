"use client";

// Choosing the wide picture across the top of one's profile, or taking it off (Settings). It is uploaded like any
// other (its hidden details are stripped before it is kept), then made the person's own; the one before it is deleted.
import { useT } from "@/components/shell/language";
import { useRef, useState } from "react";

import { coverAction, type ActionResult } from "@/app/actions";
import { uploadFile } from "@/components/composer/upload";

export function CoverPicker({ coverId }: { coverId: string | null }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<ActionResult>({});
  const picker = useRef<HTMLInputElement>(null);

  async function choose(file: File) {
    setSaid({});
    if (!file.type.startsWith("image/")) return setSaid({ error: t("A cover is a picture.") });
    setBusy(true);
    try {
      const saved = await uploadFile(file, { name: file.name });
      setSaid(await coverAction(saved.id));
    } catch (error) {
      setSaid({ error: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      setSaid(await coverAction(null));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2" data-acts>
      {coverId ? (
        // eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, stripped of its hidden details
        <img src={`/media/${coverId}`} alt={t("Your cover")} className="aspect-[3/1] w-full rounded-2xl bg-surface object-cover" />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="button button-small" onClick={() => picker.current?.click()} disabled={busy}>
          {busy ? t("Working…") : coverId ? t("Change cover") : t("Add a cover")}
        </button>
        {coverId ? (
          <button type="button" className="button button-small button-quiet" onClick={() => void remove()} disabled={busy}>{t("Remove cover")}</button>
        ) : null}
        <input
          ref={picker}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-label={t("Cover picture")}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void choose(file);
          }}
        />
      </div>
      {said.error ? <p role="alert" className="error">{said.error}</p> : null}
      {said.ok ? <p role="status" className="text-sm font-semibold text-brand-ink">{said.ok}</p> : null}
    </div>
  );
}
