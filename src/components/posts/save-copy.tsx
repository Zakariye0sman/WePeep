"use client";

// Saving a post's picture or video, with its credit burnt in (lib/media/credit-copy.tsx). The server says why not, if not.
import { saveToPhone } from "@/components/media/save-to-phone";
import { toast } from "@/components/shell/toasts";

export async function saveCopy(postId: string): Promise<void> {
  toast({ text: "Making your copy. A video can take a minute." });
  try {
    const answer = await fetch(`/post/${postId}/copy`);
    if (!answer.ok) {
      const said = (await answer.json().catch(() => null)) as { error?: string } | null;
      toast({ text: said?.error ?? "The copy could not be made. Please try again later." });
      return;
    }
    const blob = await answer.blob();
    const name = /filename="([^"]+)"/.exec(answer.headers.get("content-disposition") ?? "")?.[1] ?? "prosophic-copy";
    await saveToPhone(new File([blob], name, { type: blob.type }));
  } catch {
    toast({ text: "The copy could not be made. Please try again later." });
  }
}

export function SaveCopyButton({ postId }: { postId: string }) {
  return (
    <button type="button" className="button button-small" data-acts title="With who reported it, its label and a link back to this post" onClick={() => void saveCopy(postId)}>
      Save a copy
    </button>
  );
}
