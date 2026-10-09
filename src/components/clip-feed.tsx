"use client";

// The feed of clips: one short video to a screen, the next a swipe away, more fetched as the end comes near
// (lib/clips.ts). The clip on the screen plays, without sound until the reader asks for it; the others wait.
//
// Beside each clip: like it, read and write its comments, repost it, report it (components/clip-panels.tsx). On a wide
// screen the comments open as a second column: the clip moves over, and the column follows the feed from clip to clip.
// On a keyboard the space bar pauses and plays, and the arrows go to the clip before and the clip after. Anyone may watch and read the comments. Liking, commenting, reposting and reporting
// are the app's (the website is for looking around: components/app-only.tsx). Its claims and their evidence are on
// its own page, one tap away.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { ClipComments, ClipCommentsBeside, ClipReport } from "@/components/clip-panels";
import { useOutbox } from "@/components/outbox";
import type { ClipCard, ClipPage } from "@/lib/clips";
import { timeAgo } from "@/lib/format";

const shadow = { textShadow: "0 1px 3px rgba(0,0,0,0.8)" } as const;
const SIGN_IN = "/signin?callbackUrl=%2Fclips";
/** A screen wide enough for the comments to stand beside the clip, not over it. */
const ROOM_BESIDE = "(min-width: 1024px)";

function watchWidth(changed: () => void) {
  const query = window.matchMedia(ROOM_BESIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

type ClipProps = {
  clip: ClipCard;
  active: boolean;
  /** Stopped by the reader (a tap on it, or the space bar). Only the clip on the screen can be. */
  paused: boolean;
  muted: boolean;
  commentsOpen: boolean;
  onPause: () => void;
  onSound: () => void;
  onComments: () => void;
  onReport: () => void;
  signedIn: boolean;
};

function Clip({ clip, active, paused, muted, commentsOpen, onPause, onSound, onComments, onReport, signedIn }: ClipProps) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const [liked, setLiked] = useState(clip.liked);
  const [likes, setLikes] = useState(clip.likes);
  const [reposted, setReposted] = useState(clip.reposted);
  const [reposts, setReposts] = useState(clip.reposts);
  const [open, setOpen] = useState(false);

  // the clip on the screen plays from its start; one that is scrolled away stops
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    if (active && !paused) void player.play().catch(() => undefined);
    else player.pause();
    if (!active) player.currentTime = 0;
  }, [active, paused]);

  async function like() {
    if (!signedIn) return router.push(SIGN_IN);
    const was = { liked, likes };
    setLiked(!was.liked);   // (shown at once; put back if the site says no)
    setLikes(was.likes + (was.liked ? -1 : 1));
    try {
      const answer = await fetch(`/api/posts/${encodeURIComponent(clip.id)}/like`, { method: "POST" });
      if (!answer.ok) throw new Error(String(answer.status));
      const now = (await answer.json()) as { liked: boolean; likes: number };
      setLiked(now.liked);
      setLikes(now.likes);
    } catch {
      setLiked(was.liked);
      setLikes(was.likes);
    }
  }

  // A repost shows the clip on this person's profile and to the people who follow them (lib/votes.ts).
  async function repost() {
    if (!signedIn) return router.push(SIGN_IN);
    const was = { reposted, reposts };
    setReposted(!was.reposted);
    setReposts(was.reposts + (was.reposted ? -1 : 1));
    try {
      const answer = await fetch(`/api/posts/${encodeURIComponent(clip.id)}/repost`, { method: "POST" });
      if (!answer.ok) throw new Error(String(answer.status));
      const now = (await answer.json()) as { reposted: boolean; reposts: number };
      setReposted(now.reposted);
      setReposts(now.reposts);
    } catch {
      setReposted(was.reposted);
      setReposts(was.reposts);
    }
  }

  const name = clip.author.displayName || (clip.author.username ? `@${clip.author.username}` : "Someone");
  const pill = "flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur";
  const done = "flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white";
  const counted = "flex flex-col items-center gap-0.5 text-xs font-semibold";
  return (
    <article data-clip={clip.id} aria-label={`Clip: ${clip.caption.slice(0, 80)}`} className="relative h-full w-full snap-start snap-always overflow-hidden bg-black text-white">
      <video
        ref={video}
        src={`/media/${clip.video.id}`}
        className="h-full w-full object-contain"
        playsInline
        loop
        muted={muted}
        preload={active ? "auto" : "metadata"}
        onClick={onPause}
        aria-label={clip.caption}
      />
      {paused && active ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/50">
            <svg viewBox="0 0 24 24" className="h-8 w-8" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
          </span>
        </span>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-4 pb-4 pt-16">
        <div className="pointer-events-auto max-w-[calc(100%-4.5rem)]" style={shadow}>
          <p className="text-sm font-semibold">
            {clip.author.username ? <Link href={`/u/${clip.author.username}`} className="hover:underline">{name}</Link> : name}
            {clip.place ? (
              <>
                {" · "}
                <Link href={`/local/${clip.place.slug}`} className="hover:underline">{clip.place.name}</Link>
              </>
            ) : null}
            {/* (how long ago is worked out when the page is drawn, on the server and again on the device a moment
                later: the two may differ by a second, and the server's is kept) */}
            <span className="font-normal text-white/80" suppressHydrationWarning> · {timeAgo(new Date(clip.createdAt))}</span>
          </p>
          <p className={`mt-1 whitespace-pre-wrap break-words font-serif text-lg leading-snug ${open ? "" : "line-clamp-2"}`} onClick={() => setOpen((now) => !now)}>
            {clip.caption}
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <Link href={`/post/${clip.id}`} className="font-semibold underline underline-offset-4">
              {clip.claims ? `${clip.claims === 1 ? "1 claim" : `${clip.claims} claims`} and the evidence` : "Open the report"}
            </Link>
            {clip.video.facesBlurred ? <span className="text-white/80">Faces blurred</span> : null}
          </p>
        </div>
      </div>

      <div className="absolute bottom-4 right-3 flex flex-col items-center gap-2.5">
        <button type="button" className={counted} style={shadow} onClick={() => void like()} aria-pressed={liked} aria-label={liked ? "Take back your like" : "Like"} data-acts>
          <span className={pill}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
            </svg>
          </span>
          {likes}
        </button>
        <button type="button" className={counted} style={shadow} onClick={onComments} aria-label="Comments" aria-expanded={commentsOpen}>
          <span className={pill}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
            </svg>
          </span>
          {clip.comments}
        </button>
        {/* (nobody reposts their own: on one's own clip the button only says how many others did) */}
        <button type="button" className={`${counted} disabled:opacity-60`} style={shadow} onClick={() => void repost()} disabled={clip.mine} aria-pressed={reposted} aria-label={reposted ? "Take back your repost" : "Repost"} title={clip.mine ? "This is your own clip" : undefined} data-acts>
          <span className={reposted ? done : pill}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 12V9a2 2 0 0 1 2-2h12M15 4l3 3-3 3M20 12v3a2 2 0 0 1-2 2H6M9 20l-3-3 3-3" />
            </svg>
          </span>
          {reposts}
        </button>
        <button type="button" className={pill} onClick={() => (signedIn ? onReport() : router.push(SIGN_IN))} aria-label="Report this clip" title="Report" data-acts>
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 21V4M6 4h11l-2 4 2 4H6" />
          </svg>
        </button>
        <button type="button" className={pill} onClick={onSound} aria-pressed={!muted} aria-label={muted ? "Turn the sound on" : "Turn the sound off"} title={muted ? "Sound on" : "Sound off"}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 10v4h4l5 4V6L8 10z" />
            {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11" />}
          </svg>
        </button>
      </div>
    </article>
  );
}

export function ClipFeed({ initial, signedIn, place }: { initial: ClipPage; signedIn: boolean; place: string | null }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [clips, setClips] = useState(initial.clips);
  const [next, setNext] = useState(initial.next);
  const [at, setAt] = useState(0);
  const onScreen = useRef(0);   // (the same, for what is asked between one drawing of the page and the next)
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [height, setHeight] = useState<string | undefined>(undefined);
  const [opened, setOpened] = useState<{ what: "comments" | "report"; id: string } | null>(null);
  const fetching = useRef(false);
  const wide = useSyncExternalStore(watchWidth, () => window.matchMedia(ROOM_BESIDE).matches, () => false);

  const close = useCallback(() => setOpened(null), []);
  /** The clip that has come onto the screen: it plays, whatever was paused before. */
  const arrived = useCallback((index: number) => {
    if (onScreen.current === index) return;
    onScreen.current = index;
    setAt(index);
    setPaused(false);
  }, []);
  // (the panel says how many comments there are each time it reads them: the number on the clip's button follows)
  const commentsCounted = useCallback((id: string, total: number) => {
    setClips((have) => (have.some((clip) => clip.id === id && clip.comments !== total) ? have.map((clip) => (clip.id === id ? { ...clip, comments: total } : clip)) : have));
  }, []);

  // The feed fills the screen from where it starts to the foot (or, in the app, to the tabs along the bottom).
  const any = clips.length > 0;
  useEffect(() => {
    if (!any) return;
    const fit = () => {
      if (!scroller.current) return;
      const top = scroller.current.getBoundingClientRect().top + window.scrollY;   // (where it starts on the page)
      const tabs = document.querySelector<HTMLElement>('nav[aria-label="App"]');
      const below = tabs && getComputedStyle(tabs).display !== "none" ? tabs.getBoundingClientRect().height : 0;
      setHeight(`${Math.max(320, window.innerHeight - top - below)}px`);
    };
    const first = requestAnimationFrame(fit);
    window.addEventListener("resize", fit);
    // (and when something above it comes or goes, such as the line saying a clip is being published)
    const above = new ResizeObserver(fit);
    above.observe(document.body);
    return () => {
      cancelAnimationFrame(first);
      window.removeEventListener("resize", fit);
      above.disconnect();
    };
  }, [any]);

  const more = useCallback(async () => {
    if (!next || fetching.current) return;
    fetching.current = true;
    try {
      const answer = await fetch(`/api/clips?after=${encodeURIComponent(next)}${place ? `&place=${encodeURIComponent(place)}` : ""}`, { cache: "no-store" });
      if (!answer.ok) return;
      const page = (await answer.json()) as ClipPage;
      setClips((have) => [...have, ...page.clips.filter((clip) => !have.some((other) => other.id === clip.id))]);
      setNext(page.next);
    } catch {
      /* no connection just now: asked again when the reader scrolls on */
    } finally {
      fetching.current = false;
    }
  }, [next, place]);

  // Which clip is on the screen. And as the reader comes within two of the last one fetched, more are fetched, so
  // the scroll never stops at a wall.
  const count = clips.length;
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = Number((entry.target as HTMLElement).dataset.index);
          if (Number.isNaN(index)) continue;
          arrived(index);
          if (index >= count - 2) void more();
        }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-index]").forEach((slot) => watcher.observe(slot));
    return () => watcher.disconnect();
  }, [count, height, more, arrived]);

  // On a keyboard: the space bar pauses and plays the clip on the screen; the arrows go to the clip before and the
  // clip after. Not while something is being typed, nor while a window is open over the feed.
  useEffect(() => {
    // (someone going from button to button with the Tab key uses the space bar to press them, as buttons are
    // pressed: for them it is left alone. A button that was only clicked on does not hold on to it.)
    let tabbing = false;
    let taken = false;
    const onPointer = () => {
      tabbing = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") tabbing = true;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if (document.querySelector("dialog[open]")) return;
      if (event.key === " ") {
        if (tabbing && target && ["BUTTON", "A"].includes(target.tagName)) return;
        event.preventDefault();
        taken = true;
        if (!event.repeat) setPaused((now) => !now);
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const root = scroller.current;
        const to = onScreen.current + (event.key === "ArrowDown" ? 1 : -1);
        if (!root || to < 0 || to >= count) return;
        event.preventDefault();
        root.scrollTo({ top: to * root.clientHeight, behavior: "smooth" });
      }
    };
    // (some browsers press a button when the space bar comes UP: a press that paused the clip must not also do that)
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== " " || !taken) return;
      taken = false;
      event.preventDefault();
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [count]);

  // A clip this person just posted is sent in the background (lib/outbox): when it has been published, the feed is
  // read again from the top, and it is there.
  const outbox = useOutbox();
  const published = outbox ? outbox.filter((item) => item.state === "sent").length : null;
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (published === null) return;
    if (seen.current !== null && published > seen.current) {
      void fetch(`/api/clips${place ? `?place=${encodeURIComponent(place)}` : ""}`, { cache: "no-store" })
        .then((answer) => (answer.ok ? (answer.json() as Promise<ClipPage>) : null))
        .then((page) => {
          if (!page) return;
          setClips(page.clips);
          setNext(page.next);
          onScreen.current = 0;
          setAt(0);
          scroller.current?.scrollTo({ top: 0 });
        })
        .catch(() => undefined);
    }
    seen.current = published;
  }, [published, place]);

  if (clips.length === 0) {
    return (
      <div className="card mt-2 p-6" data-clips-empty>
        <p>{place ? "No clips from this place yet." : "No clips yet."}</p>
        <p className="mt-3 hidden app:block"><Link href="/capture" className="button button-primary">Record the first one</Link></p>
      </div>
    );
  }
  // The comments: beside the clip where there is room (they are then the comments of whichever clip is on the screen),
  // over it where there is not (they are then the comments of the clip whose button was pressed).
  const beside = wide && opened?.what === "comments";
  const shown = clips[Math.min(at, clips.length - 1)];
  const tall = height ?? "70dvh";
  return (
    <>
      <div className={beside ? "lg:flex lg:items-start lg:justify-center lg:gap-4" : undefined}>
        <div
          ref={scroller}
          data-clips
          className={`clips-sweep -mx-4 -mb-24 snap-y snap-mandatory overflow-y-auto overscroll-contain bg-black app:-mb-32 md:mx-auto md:max-w-md md:rounded-xl ${beside ? "lg:mx-0 lg:w-[28rem] lg:shrink-0" : ""}`}
          style={{ height: tall }}
        >
          {clips.map((clip, index) => (
            <div key={clip.id} data-index={index} className="h-full">
              <Clip
                clip={clip}
                active={index === at}
                paused={index === at && paused}
                muted={muted}
                commentsOpen={opened?.what === "comments" && (beside || opened.id === clip.id)}
                onPause={() => setPaused((now) => !now)}
                onSound={() => setMuted((now) => !now)}
                onComments={() => setOpened((now) => (wide && now?.what === "comments" ? null : { what: "comments", id: clip.id }))}
                onReport={() => setOpened({ what: "report", id: clip.id })}
                signedIn={signedIn}
              />
            </div>
          ))}
        </div>
        {beside ? <ClipCommentsBeside postId={shown.id} signedIn={signedIn} onClose={close} onCount={commentsCounted} height={tall} /> : null}
      </div>
      {!wide && opened?.what === "comments" ? <ClipComments key={opened.id} postId={opened.id} signedIn={signedIn} onClose={close} onCount={commentsCounted} /> : null}
      {opened?.what === "report" ? <ClipReport key={opened.id} postId={opened.id} onClose={close} /> : null}
    </>
  );
}
