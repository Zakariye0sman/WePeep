"use client";

// Choosing a profile picture, or taking it off (Settings). The picture is uploaded like any other (its hidden details
// are stripped before it is kept), then made the person's own; the one before it is deleted.
import { useT } from "@/components/shell/language";
import { useRef, useState } from "react";

import { avatarAction, type ActionResult } from "@/app/actions";
import { Avatar } from "@/components/people/avatar";
import { uploadFile } from "@/components/composer/upload";

export function AvatarPicker({ person }: { person: { avatarId: string | null; username: string | null; displayName: string | null } }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<ActionResult>({});
  const picker = useRef<HTMLInputElement>(null);

  async function choose(file: File) {
    setSaid({});
    if (!file.type.startsWith("image/")) return setSaid({ error: t("A profile picture is a picture.") });
    setBusy(true);
    try {
      const saved = await uploadFile(file, { name: file.name });
      setSaid(await avatarAction(saved.id));
    } catch (error) {
      setSaid({ error: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      setSaid(await avatarAction(null));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4" data-acts>
      <Avatar person={person} size={72} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="button button-small" onClick={() => picker.current?.click()} disabled={busy}>
          {busy ? t("Working…") : person.avatarId ? t("Change picture") : t("Add a picture")}
        </button>
        {person.avatarId ? (
          <button type="button" className="button button-small button-quiet" onClick={() => void remove()} disabled={busy}>{t("Remove")}</button>
        ) : null}
        <input
          ref={picker}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-label={t("Profile picture")}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void choose(file);
          }}
        />
      </div>
      {said.error ? <p role="alert" className="error w-full">{said.error}</p> : null}
      {said.ok ? <p role="status" className="w-full text-sm font-semibold text-brand-ink">{said.ok}</p> : null}
    </div>
  );
}
