"use client";

// A picture full screen (the owner, 15 October 2026: "Tapping a photo doesn't open it full screen with pinch-zoom"):
// the whole picture on black. Two fingers spread bring it closer (up to four times), about the point between them; one
// finger then moves it about; two taps go in, to where they were, and out again. A post's other pictures are a swipe to
// the side away; a swipe down, the cross or Escape closes it. On a computer the wheel zooms and the arrow keys go from
// picture to picture.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";

export type Picture = { id: string; altText: string | null };

/** As close as it comes, and where two taps take it. */
const CLOSEST = 4;
const TAPPED_IN = 2.5;

type View = { scale: number; x: number; y: number };
const WHOLE: View = { scale: 1, x: 0, y: 0 };
type Point = { x: number; y: number };
type Gesture = { from: View; start: Point; apart: number; mid: Point; at: number; moved: boolean };

export function PhotoViewer({ pictures, start, onClose }: { pictures: Picture[]; start: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(Math.min(Math.max(start, 0), pictures.length - 1));
  const [view, setView] = useState<View>(WHOLE);
  const [drag, setDrag] = useState<Point>({ x: 0, y: 0 });
  const [moving, setMoving] = useState(false);
  const fingers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const picture = pictures[at];
  if (!picture) return null;

  function go(to: number) {
    if (to < 0 || to >= pictures.length) return;
    setAt(to);
    setView(WHOLE);
  }
  function close() {
    dialog.current?.close();
  }
  /** The middle of the screen, where the picture's own middle is. */
  function centre(): Point {
    const box = stage.current?.getBoundingClientRect();
    return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 };
  }
  /** A view kept from carrying the picture off the screen (and never smaller than the whole of it). */
  function kept(next: View): View {
    const box = stage.current?.getBoundingClientRect();
    if (!box || next.scale <= 1) return WHOLE;
    const room = { x: (box.width * (next.scale - 1)) / 2, y: (box.height * (next.scale - 1)) / 2 };
    return { scale: Math.min(CLOSEST, next.scale), x: Math.min(room.x, Math.max(-room.x, next.x)), y: Math.min(room.y, Math.max(-room.y, next.y)) };
  }
  /** Brought to `scale`, with the point of the screen at `point` (and before at `was`) staying under it. */
  function about(from: View, scale: number, was: Point, point: Point): View {
    const middle = centre();
    const by = scale / from.scale;
    return kept({ scale, x: point.x - middle.x - by * (was.x - middle.x - from.x), y: point.y - middle.y - by * (was.y - middle.y - from.y) });
  }

  function down(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [one, two] = [...fingers.current.values()];
    gesture.current = two
      ? { from: view, start: one, apart: Math.hypot(two.x - one.x, two.y - one.y), mid: { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 }, at: event.timeStamp, moved: true }
      : { from: view, start: one, apart: 0, mid: one, at: event.timeStamp, moved: false };
    setMoving(true);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!fingers.current.has(event.pointerId)) return;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const now = gesture.current;
    if (!now) return;
    const [one, two] = [...fingers.current.values()];
    if (two && now.apart) {
      // two fingers: closer or further, about the point between them
      const apart = Math.hypot(two.x - one.x, two.y - one.y);
      setView(about(now.from, Math.min(CLOSEST, Math.max(1, (now.from.scale * apart) / now.apart)), now.mid, { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 }));
      return;
    }
    const moved = { x: one.x - now.start.x, y: one.y - now.start.y };
    if (Math.hypot(moved.x, moved.y) > 8) now.moved = true;
    if (now.from.scale > 1) setView(kept({ ...now.from, x: now.from.x + moved.x, y: now.from.y + moved.y }));
    else setDrag(Math.abs(moved.x) > Math.abs(moved.y) ? { x: moved.x, y: 0 } : { x: 0, y: Math.max(0, moved.y) });
  }
  function up(event: PointerEvent<HTMLDivElement>) {
    if (!fingers.current.delete(event.pointerId)) return;
    const now = gesture.current;
    const left = [...fingers.current.values()];
    if (left.length === 1) {
      // one of two fingers lifted: the other moves the picture on from here
      gesture.current = { from: view, start: left[0], apart: 0, mid: left[0], at: event.timeStamp, moved: true };
      return;
    }
    if (left.length > 1) return;
    gesture.current = null;
    setMoving(false);
    setDrag({ x: 0, y: 0 });
    if (!now) return;
    const moved = { x: event.clientX - now.start.x, y: event.clientY - now.start.y };
    if (now.from.scale <= 1 && !now.apart && event.type === "pointerup") {
      if (Math.abs(moved.x) > 60 && Math.abs(moved.x) > Math.abs(moved.y)) return go(at + (moved.x < 0 ? 1 : -1));
      if (moved.y > 110 && moved.y > Math.abs(moved.x)) return close();
    }
    if (now.moved || event.type !== "pointerup" || event.timeStamp - now.at > 300) return;
    // a tap: two of them go in, to where they were, and out again
    const tap = lastTap.current;
    if (tap && event.timeStamp - tap.at < 320 && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 40) {
      lastTap.current = null;
      const point = { x: event.clientX, y: event.clientY };
      setView(view.scale > 1 ? WHOLE : about(WHOLE, TAPPED_IN, point, point));
    } else {
      lastTap.current = { at: event.timeStamp, x: event.clientX, y: event.clientY };
    }
  }
  function wheel(event: WheelEvent<HTMLDivElement>) {
    const point = { x: event.clientX, y: event.clientY };
    setView(about(view, Math.min(CLOSEST, Math.max(1, view.scale * (event.deltaY < 0 ? 1.15 : 1 / 1.15))), point, point));
  }
  function key(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "ArrowLeft") go(at - 1);
    if (event.key === "ArrowRight") go(at + 1);
  }

  const round = "flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25 disabled:opacity-30";
  return (
    <dialog
      ref={dialog}
      aria-label={pictures.length > 1 ? `Picture ${at + 1} of ${pictures.length}` : "Picture"}
      onClose={onClose}
      onKeyDown={key}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden p-0 text-white backdrop:bg-black"
      style={{ backgroundColor: `rgba(0, 0, 0, ${1 - Math.min(drag.y / 500, 0.6)})` }}
    >
      <div ref={stage} className="relative h-full w-full touch-none select-none" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}>
        {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, stripped of its hidden details */}
        <img
          key={picture.id}
          src={`/media/${picture.id}`}
          alt={picture.altText ?? ""}
          draggable={false}
          className="absolute inset-0 m-auto max-h-full max-w-full object-contain"
          style={{ transform: `translate(${view.x + drag.x}px, ${view.y + drag.y}px) scale(${view.scale})`, transition: moving ? "none" : "transform 0.2s ease-out" }}
        />
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <button type="button" className={`${round} pointer-events-auto`} onClick={close} aria-label="Close the picture" title="Close" autoFocus>
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        {pictures.length > 1 ? <span className="rounded-full bg-black/50 px-3 py-1 text-sm font-semibold tabular-nums">{at + 1} / {pictures.length}</span> : null}
        <span className="w-11" />
      </div>
      {pictures.length > 1 ? (
        <>
          <button type="button" className={`${round} absolute left-3 top-1/2 -translate-y-1/2`} onClick={() => go(at - 1)} disabled={at === 0} aria-label="The picture before">
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <button type="button" className={`${round} absolute right-3 top-1/2 -translate-y-1/2`} onClick={() => go(at + 1)} disabled={at === pictures.length - 1} aria-label="The picture after">
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
          </button>
        </>
      ) : null}
      {picture.altText ? <p className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-sm">{picture.altText}</p> : null}
    </dialog>
  );
}
