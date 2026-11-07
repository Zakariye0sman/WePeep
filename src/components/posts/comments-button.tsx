"use client";

// The way to a post's comments from a feed (the owner, 31 October 2026): the sheet the clips use, from the foot of the
// screen (components/clips/clip-panels.tsx), over the feed and not in place of it. It stops at two-thirds of the screen,
// with the post brought up into the space left above it, and its handle takes it to nearly full height. Underneath it is
// a link to the post's own page: where a wide screen goes, and what works before the page's scripts have started.
import { useT } from "@/components/shell/language";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useViewer } from "@/components/shell/signed-in";

// (loaded when it is first asked for: most people reading a feed open no comments)
const CommentsSheet = dynamic(() => import("@/components/clips/clip-panels").then((panels) => panels.CommentsSheet), { ssr: false });

/** A screen as wide as this has room for the post's own page, and a sheet the width of it would be no use. */
const WIDE = "(min-width: 1024px)";

/** The speech bubble, under a post. */
export function CommentIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[1.375rem] w-[1.375rem]" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.5a8.5 8.5 0 0 0-7.3 12.8L3.5 20.5l4.2-1.2A8.5 8.5 0 1 0 12 3.5z" />
    </svg>
  );
}

/** `count`: how many to say, none on a heated thread (components/posts/post-card.tsx). */
export function CommentsButton({ postId, count = 0 }: { postId: string; count?: number }) {
  const t = useT();
  const viewer = useViewer();
  const link = useRef<HTMLAnchorElement>(null);
  const [open, setOpen] = useState(false);
  const closed = () => {
    delete document.documentElement.dataset.commentsOpen;
    setOpen(false);
  };
  return (
    <>
      <Link
        ref={link}
        href={`/post/${postId}#discussion-title`}
        className="action"
        aria-label={t("Comments")}
        title={t("Comments")}
        onClick={(event) => {
          if (window.matchMedia(WIDE).matches) return;
          event.preventDefault();
          event.stopPropagation();   // (no new screen is coming: components/shell/navigation-skeleton.tsx is not told)
          document.documentElement.dataset.commentsOpen = "1";   // (room under a short page: globals.css)
          const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          link.current?.closest("article")?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
          setOpen(true);
        }}
      >
        <CommentIcon />
        {count ? <span>{count}</span> : null}
      </Link>
      {/* (in <body>, not in the card: a finger held on a comment is not one held on the card, components/posts/post-menu.tsx) */}
      {open ? createPortal(<CommentsSheet postId={postId} signedIn={viewer !== null} onClose={closed} />, document.body) : null}
    </>
  );
}
