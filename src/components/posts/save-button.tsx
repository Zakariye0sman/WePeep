"use client";

// Saving a post to find again (the owner, 15 October 2026: "Save or bookmark posts and clips"; lib/posts/saves.ts): a
// bookmark beside Share, filled when it is saved. Only the person sees what they saved ("Saved posts", on their You
// screen). The app's: the website does not show it (data-acts). Taken out of Saved posts, it can be put back at once
// ("Undo", components/shell/toasts.tsx): every button for that post on the page shows it (SAVED, heard here).
import { useT } from "@/components/shell/language";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { signInFor } from "@/components/clips/heart-burst";
import { toast } from "@/components/shell/toasts";

type Look = "icon" | "button" | "clip";

/** A post saved or taken out of Saved posts, told to every button for it on the page. */
export const SAVED = "wepeop:saved";

/** Saves a post or takes it out (the site switches it): whether it is saved now; "sign in"; or null when it could not. */
async function switchSaved(postId: string): Promise<boolean | "sign in" | null> {
  try {
    const answer = await fetch(`/api/posts/${encodeURIComponent(postId)}/save`, { method: "POST" });
    if (answer.status === 401) return "sign in";
    if (!answer.ok) return null;
    const saved = ((await answer.json()) as { saved: boolean }).saved;
    window.dispatchEvent(new CustomEvent(SAVED, { detail: { postId, saved } }));
    return saved;
  } catch {
    return null;
  }
}

/** Says it was taken out of Saved posts, with the way to put it back. */
function savedOut(postId: string): void {
  toast({
    text: "Removed from Saved posts",
    undo: async () => {
      if ((await switchSaved(postId)) !== true) throw new Error("not saved again");
    },
  });
}

export function SaveButton({ postId, saved: was, look = "icon", className = "" }: { postId: string; saved: boolean; look?: Look; className?: string }) {
  const t = useT();
  const router = useRouter();
  const [saved, setSaved] = useState(was);

  // (saved or taken out somewhere else on the page: its menu, or Undo)
  useEffect(() => {
    const heard = (event: Event) => {
      const said = (event as CustomEvent<{ postId: string; saved: boolean }>).detail;
      if (said?.postId === postId) setSaved(said.saved);
    };
    window.addEventListener(SAVED, heard);
    return () => window.removeEventListener(SAVED, heard);
  }, [postId]);

  async function flip() {
    const before = saved;
    setSaved(!before);   // (shown at once; put back if the site says no)
    const now = await switchSaved(postId);
    if (now === "sign in") {
      setSaved(before);
      return router.push(signInFor());
    }
    if (now === null) return setSaved(before);
    setSaved(now);
    if (!now) savedOut(postId);
  }

  const icon = (
    <svg viewBox="0 0 24 24" className={look === "clip" ? "h-7 w-7" : "h-[1.375rem] w-[1.375rem]"} aria-hidden="true" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth={look === "clip" ? 2 : 1.75} strokeLinejoin="round">
      <path d="M6 4h12v17l-6-4-6 4z" />
    </svg>
  );
  if (look === "button") {
    return (
      <button type="button" className={`button button-small ${className}`} onClick={() => void flip()} aria-pressed={saved} data-acts>
        {icon}
        {saved ? t("Saved") : t("Save")}
      </button>
    );
  }
  return (
    <button
      type="button"
      // (in the clips, down the side: the icon alone, as the like and the comments beside it; filled once saved)
      className={look === "clip" ? `flex h-11 w-11 items-center justify-center rounded-full text-white [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.8))] ${className}` : `flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface ${saved ? "text-brand-ink" : "text-ink-soft hover:text-ink"} ${className}`}
      onClick={() => void flip()}
      aria-pressed={saved}
      aria-label={t("Save")}
      title={saved ? t("Saved") : t("Save")}
      data-acts
    >
      {icon}
    </button>
  );
}
