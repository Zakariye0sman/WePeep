"use client";

// A post's like, under it in a feed and on its own page: a heart that fills in, and how many, as in the feeds people know.
// A like is shown and counted, and never changes where a post appears. Liking is the app's: the website says how many.
import { useT } from "@/components/shell/language";
import { useEffect, useState } from "react";

import { POST_LIKED, signInFor } from "@/components/clips/heart-burst";
import { useViewer } from "@/components/shell/signed-in";
import { queueTap } from "@/lib/outbox/taps";

const heart = "M12 20.5s-7.5-4.6-9.2-9.1C1.7 8.3 3.6 5 7 5c2 0 3.7 1.1 5 2.9C13.3 6.1 15 5 17 5c3.4 0 5.3 3.3 4.2 6.4-1.7 4.5-9.2 9.1-9.2 9.1z";

function Heart({ filled = false }: { filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[1.375rem] w-[1.375rem]" aria-hidden="true" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d={heart} />
    </svg>
  );
}

export function LikeButton({ postId, likes: was, liked: wasLiked }: { postId: string; likes: number; liked: boolean }) {
  const t = useT();
  const [liked, setLiked] = useState(wasLiked);
  const [likes, setLikes] = useState(was);
  const viewer = useViewer();

  // (two taps on its picture like it as well)
  useEffect(() => {
    const seen = (event: Event) => {
      const told = (event as CustomEvent<{ postId: string; likes: number }>).detail;
      if (told.postId !== postId) return;
      setLiked(true);
      setLikes(told.likes);
    };
    window.addEventListener(POST_LIKED, seen);
    return () => window.removeEventListener(POST_LIKED, seen);
  }, [postId]);

  async function flip() {
    const before = { liked, likes };
    setLiked(!liked);
    setLikes(likes + (liked ? -1 : 1));
    const answer = navigator.onLine === false ? null : await fetch(`/api/posts/${encodeURIComponent(postId)}/like`, { method: "POST" }).catch(() => null);
    // (no connection: the like is kept on this phone, with when it was tapped, and sent when there is one)
    if (answer === null && viewer) {
      queueTap({ owner: viewer.id, kind: "like", target: postId, want: !before.liked });
      return;
    }
    if (answer?.status === 401) {
      window.location.assign(signInFor());
      return;
    }
    if (!answer?.ok) {
      setLiked(before.liked);
      setLikes(before.likes);
      return;
    }
    const now = (await answer.json()) as { liked: boolean; likes: number };
    setLiked(now.liked);
    setLikes(now.likes);
  }

  return (
    <>
      <button type="button" className={`action ${liked ? "!text-[color:var(--breaking)]" : ""}`} onClick={() => void flip()} aria-pressed={liked} aria-label={t("Like")} title={t("Likes are shown but never change where a post appears")} data-acts>
        <Heart filled={liked} />
        {likes ? <span data-counts>{likes}</span> : null}
      </button>
      {/* (on the website, how many, and nothing to press) */}
      {likes ? <span className="action app:hidden" data-counts aria-label={`${likes} ${likes === 1 ? "like" : "likes"}`}><Heart />{likes}</span> : null}
    </>
  );
}
