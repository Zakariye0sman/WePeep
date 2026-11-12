"use client";

// Which folder a saved post is in (lib/posts/saves.ts): one of the person's folders, a new one named here, or none.
import { useT } from "@/components/shell/language";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { saveFolderAction } from "@/app/actions";

export function SaveFolderPicker({ postId, folder, folders }: { postId: string; folder: string | null; folders: string[] }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState("");
  const [busy, start] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);

  const put = (name: string | null) =>
    start(async () => {
      setProblem(null);
      const result = await saveFolderAction(postId, name);
      if (result.error) return setProblem(result.error);
      setOpen(false);
      setNaming("");
      router.refresh();
    });

  if (!open) {
    return (
      <p className="mt-1 px-1 text-sm" data-folder-picker>
        {folder ? <span className="text-ink-soft">In “{folder}” · </span> : null}
        <button type="button" className="button button-small button-quiet" onClick={() => setOpen(true)}>{folder ? t("Move") : t("Put in a folder")}</button>
      </p>
    );
  }
  return (
    <div className="mt-2 space-y-3 rounded-2xl bg-surface p-3 text-sm" data-folder-picker>
      {folders.some((name) => name !== folder) || folder ? (
        <div className="flex flex-wrap gap-2">
          {folders
            .filter((name) => name !== folder)
            .map((name) => (
              <button key={name} type="button" className="button button-small" disabled={busy} onClick={() => put(name)}>{name}</button>
            ))}
          {folder ? <button type="button" className="button button-small button-quiet" disabled={busy} onClick={() => put(null)}>Out of “{folder}”</button> : null}
        </div>
      ) : null}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (naming.trim()) put(naming);
        }}
      >
        <label htmlFor={`folder-${postId}`} className="sr-only">{t("A new folder")}</label>
        <input id={`folder-${postId}`} className="field min-w-0 flex-1" placeholder="A new folder" maxLength={40} value={naming} onChange={(event) => setNaming(event.target.value)} />
        <button type="submit" className="button button-small button-primary" disabled={busy || !naming.trim()}>{t("Add")}</button>
      </form>
      <button type="button" className="button button-small button-quiet" onClick={() => setOpen(false)}>{t("Close")}</button>
      {problem ? <p role="alert" className="error">{problem}</p> : null}
    </div>
  );
}
