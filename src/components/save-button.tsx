"use client";

// Saving a post to find again (the owner, 15 October 2026: "Save or bookmark posts and clips"; lib/saves.ts): a
// bookmark beside Share, filled when it is saved. Only the person sees what they saved ("Saved posts", on their You
// screen). The app's: the website does not show it (data-acts).
import { useRouter } from "next/navigation";
import { useState } from "react";

import { signInFor } from "@/components/heart-burst";

type Look = "icon" | "button" | "clip";

export function SaveButton({ postId, saved: was, look = "icon", className = "" }: { postId: string; saved: boolean; look?: Look; className?: string }) {
  const router = useRouter();
  const [saved, setSaved] = useState(was);

  async function flip() {
    const before = saved;
    setSaved(!before);   // (shown at once; put back if the site says no)
    try {
      const answer = await fetch(`/api/posts/${encodeURIComponent(postId)}/save`, { method: "POST" });
      if (answer.status === 401) {
        setSaved(before);
        return router.push(signInFor());
      }
      if (!answer.ok) throw new Error(String(answer.status));
      setSaved(((await answer.json()) as { saved: boolean }).saved);
    } catch {
      setSaved(before);
    }
  }

  const icon = (
    <svg viewBox="0 0 24 24" className={look === "clip" ? "h-6 w-6" : "h-5 w-5"} aria-hidden="true" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M6 4h12v17l-6-4-6 4z" />
    </svg>
  );
  if (look === "button") {
    return (
      <button type="button" className={`button button-small ${className}`} onClick={() => void flip()} aria-pressed={saved} data-acts>
        {icon}
        {saved ? "Saved" : "Save"}
      </button>
    );
  }
  return (
    <button
      type="button"
      className={look === "clip" ? `flex h-12 w-12 items-center justify-center rounded-full text-white backdrop-blur ${saved ? "bg-brand" : "bg-black/45"} ${className}` : `flex h-9 w-9 items-center justify-center rounded-full hover:bg-surface ${saved ? "text-brand-ink" : "text-ink-soft hover:text-ink"} ${className}`}
      onClick={() => void flip()}
      aria-pressed={saved}
      aria-label="Save"
      title={saved ? "Saved" : "Save"}
      data-acts
    >
      {icon}
    </button>
  );
}
