"use client";

// Swipes in Messages (the owner, 5 November 2026, as WhatsApp, Instagram and iMessage have them): a message swiped to
// the right is answered (as its "Reply" does), and a conversation in the Inbox swiped to the left is archived, with
// Undo (as "Archive" in it does). Only a finger: a mouse and the keyboard have the buttons, which stay. A swipe must be
// mostly sideways, so scrolling up and down is never taken for one; it follows the finger, and past SWIPE_PX it is done,
// with a tap felt in the hand (components/shell/haptics.ts).
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { archiveFromListAction } from "@/app/actions";
import { buzz } from "@/components/shell/haptics";
import { toast } from "@/components/shell/toasts";

/** How far a finger goes for a swipe to count, and the most the row follows it. */
const SWIPE_PX = 64;
const FOLLOW_PX = 96;

function useSwipe(toward: "left" | "right", done: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const [moved, setMoved] = useState(0);
  const [held, setHeld] = useState(false);
  const reset = () => {
    start.current = null;
    setHeld(false);
    setMoved(0);
  };
  return {
    style: { transform: moved ? `translateX(${moved}px)` : undefined, transition: held ? "none" : "transform 160ms ease-out", touchAction: "pan-y" } as const,
    onPointerDown(event: React.PointerEvent) {
      if (event.pointerType !== "touch") return;
      swiped.current = false;
      start.current = { x: event.clientX, y: event.clientY };
    },
    onPointerMove(event: React.PointerEvent) {
      if (!start.current) return;
      const across = event.clientX - start.current.x;
      const down = event.clientY - start.current.y;
      if (!held) {
        // (mostly sideways, the way it goes, or it is a scroll and nothing here)
        if (Math.abs(down) > 12 && Math.abs(down) > Math.abs(across)) return reset();
        if (Math.abs(across) < 12 || Math.abs(across) < Math.abs(down) * 1.5) return;
        setHeld(true);
      }
      const along = toward === "right" ? Math.max(0, across) : Math.min(0, across);
      setMoved(Math.max(-FOLLOW_PX, Math.min(FOLLOW_PX, along)));
    },
    onPointerUp() {
      if (held && Math.abs(moved) >= SWIPE_PX) {
        swiped.current = true;
        buzz();
        done();
      }
      reset();
    },
    onPointerCancel: reset,
    // (the tap a finger lifting makes is not also a press on the link under it)
    onClickCapture(event: React.MouseEvent) {
      if (!swiped.current) return;
      swiped.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

/** A message: swiped to the right, it is answered (`reply`: its "Reply" address; none, nothing). */
export function SwipeToReply({ reply, className, children }: { reply: string | null; className: string; children: React.ReactNode }) {
  const router = useRouter();
  const swipe = useSwipe("right", () => reply && router.push(reply, { scroll: false }));
  if (!reply) return <div className={className}>{children}</div>;
  return (
    <div className={className} {...swipe} data-swipe-reply>
      {children}
    </div>
  );
}

/** A conversation in a list: swiped to the left, archived (or, among the archived, back to the inbox), with Undo. */
export function SwipeToArchive({ conversationId, archived, off = false, children }: { conversationId: string; archived: boolean; off?: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const send = async (archive: boolean) => {
    await archiveFromListAction(conversationId, archive);
    router.refresh();
  };
  const swipe = useSwipe("left", () => {
    void send(!archived).then(
      () => toast({ text: archived ? "Back in the inbox" : "Archived", undo: () => send(archived) }),
      () => toast({ text: "That could not be done just now. Please try again." }),
    );
  });
  if (off) return <>{children}</>;
  return (
    <div {...swipe} data-swipe-archive>
      {children}
    </div>
  );
}
