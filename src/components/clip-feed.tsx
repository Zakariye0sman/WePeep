"use client";

// The feed of clips: one picture or short video to a screen, the next a swipe away, more fetched as the end comes near
// (lib/clips.ts). A video on the screen plays, without sound until the reader asks for it; the others wait.
//
// Beside each clip: like it, read and write its comments, repost it, report it (components/clip-panels.tsx). On a wide
// screen the comments open as a second column: the clip moves over, and the column follows the feed from clip to clip.
// On a keyboard the space bar pauses and plays, and the arrows go to the clip before and the clip after.
//
// On the clip itself (the owner, 15 October 2026): a tap pauses a video and plays it again; a finger held on it pauses
// it while it is held (and what is drawn over it fades away); two taps like it, with a heart where they were; a tap on
// a picture opens it full screen. Along the foot of a video, the bar of how far it has played: it can be dragged.
//
// Anyone may watch and read the comments. Liking, commenting, reposting and reporting
// are the app's (the website is for looking around: components/app-only.tsx). Its claims and their evidence are on
// its own page, one tap away.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";

import { InlineAvatar } from "@/components/avatar";
import { ClipComments, ClipCommentsBeside, ClipReport } from "@/components/clip-panels";
import { watchFeedKeys } from "@/components/feed-keys";
import { autoplayOn } from "@/components/autoplay";
import { HeartBursts, inTheApp, likeOnce, useBursts } from "@/components/heart-burst";
import { useOutbox } from "@/components/outbox";
import { PhotoViewer } from "@/components/photo-viewer";
import { REFRESH } from "@/components/pull-to-refresh";
import { SaveButton } from "@/components/save-button";
import { ShareButton } from "@/components/share-button";
import { useTaps, type Spot } from "@/components/taps";
import { toast } from "@/components/toasts";
import { TranslatePost } from "@/components/translate-post";
import { VerifiedMark } from "@/components/verified-mark";
import { useViewer } from "@/components/viewer";
import { clockOf } from "@/lib/camera";
import type { ClipCard, ClipPage } from "@/lib/clips";
import { timeAgo, viewsWord } from "@/lib/format";

const shadow = { textShadow: "0 1px 3px rgba(0,0,0,0.8)" } as const;
/** The clips counted as watched on this page: each once, however often it comes back onto the screen. */
const watched = new Set<string>();
/** How long a clip is on the screen (and a video playing) before it counts as watched. */
const WATCHED_MS = 2000;
const SIGN_IN = "/signin?callbackUrl=%2Fclips";
/** A screen wide enough for the comments to stand beside the clip, not over it. */
const ROOM_BESIDE = "(min-width: 1024px)";

function watchWidth(changed: () => void) {
  const query = window.matchMedia(ROOM_BESIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

/** How fast the videos may play: a tap on the speed goes to the next, round again. */
const SPEEDS = [1, 1.5, 2, 0.5];
const nextSpeed = (now: number) => SPEEDS[(SPEEDS.indexOf(now) + 1) % SPEEDS.length];
const speedWord = (speed: number) => `${speed}×`;

type ClipProps = {
  clip: ClipCard;
  active: boolean;
  /** Stopped by the reader (a tap on it, or the space bar). Only the clip on the screen can be. */
  paused: boolean;
  muted: boolean;
  /** How fast the videos play (SPEEDS): the reader's choice, for every clip while the feed is open. */
  speed: number;
  commentsOpen: boolean;
  onPause: () => void;
  onSound: () => void;
  onSpeed: () => void;
  onComments: () => void;
  onReport: () => void;
  signedIn: boolean;
};

/** What a clip made as an answer answers (it quotes it), unless that is gone or by someone the reader muted or blocked. */
function Answering({ answering }: { answering: NonNullable<ClipCard["answering"]> }) {
  const viewer = useViewer();
  const kept = answering.authorId !== null && Boolean(viewer?.quiet.includes(answering.authorId));
  const said = answering.gone ? `Answering a post since ${answering.gone}` : kept || !answering.id ? "Answering a post by someone you muted or blocked" : null;
  return (
    <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2" /></svg>
      {said ?? <Link href={`/post/${answering.id}`} className="underline underline-offset-4">Answering {answering.by}{answering.clip ? "’s clip" : ""}</Link>}
    </p>
  );
}

function Clip({ clip, active, paused, muted, speed, commentsOpen, onPause, onSound, onSpeed, onComments, onReport, signedIn }: ClipProps) {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  // (set on the video as the default too, which it keeps when it loads its source again)
  useEffect(() => {
    if (!video.current) return;
    video.current.defaultPlaybackRate = speed;
    video.current.playbackRate = speed;
  }, [speed]);
  const [liked, setLiked] = useState(clip.liked);
  const [likes, setLikes] = useState(clip.likes);
  const [reposted, setReposted] = useState(clip.reposted);
  const [reposts, setReposts] = useState(clip.reposts);
  const [open, setOpen] = useState(false);
  /** A finger held on the video (it pauses while held), and the picture opened full screen. */
  const [held, setHeld] = useState(false);
  const [viewing, setViewing] = useState(false);
  const { bursts, burst, gone } = useBursts();
  /** How far the video has played (drawn on the bar each frame), and the bar being dragged. */
  const bar = useRef<HTMLSpanElement>(null);
  const [clock, setClock] = useState({ now: 0, total: 0 });
  const [scrubbing, setScrubbing] = useState(false);
  const [views, setViews] = useState(clip.views);
  /** An upsetting clip, covered until the reader chooses to see it (components/sensitive-cover.tsx has the rule). */
  const viewer = useViewer();
  const [uncovered, setUncovered] = useState(false);
  const covered = clip.sensitive && !uncovered && viewer?.coverSensitive !== false;

  // the clip on the screen plays from its start; one that is scrolled away stops
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    if (active && !paused && !held && !covered) void player.play().catch(() => undefined);
    else player.pause();
    if (!active) player.currentTime = 0;
  }, [active, paused, held, covered]);

  // the bar along the foot follows the video on the screen, drawn each frame without drawing the page again
  const kind = clip.media.kind;
  useEffect(() => {
    if (!active || kind !== "VIDEO") return;
    let frame = 0;
    const draw = () => {
      const player = video.current;
      if (player && bar.current && player.duration > 0) bar.current.style.transform = `scaleX(${player.currentTime / player.duration})`;
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [active, kind]);

  // watched: two seconds on the screen (a video playing then), once a page; only the number goes up (lib/clips.ts)
  useEffect(() => {
    if (!active || watched.has(clip.id)) return;
    const timer = setTimeout(() => {
      if (watched.has(clip.id) || (kind === "VIDEO" && (video.current?.paused ?? true))) return;
      watched.add(clip.id);
      void fetch(`/api/posts/${encodeURIComponent(clip.id)}/view`, { method: "POST" })
        .then((answer) => (answer.ok ? (answer.json() as Promise<{ views: number }>) : null))
        .then((now) => {
          if (now) setViews(now.views);
        })
        .catch(() => undefined);
    }, WATCHED_MS);
    return () => clearTimeout(timer);
  }, [active, clip.id, kind]);

  /** Moves the video to where the bar was touched. */
  function seek(event: PointerEvent<HTMLDivElement>) {
    const player = video.current;
    if (!player || !(player.duration > 0)) return;
    const box = event.currentTarget.getBoundingClientRect();
    player.currentTime = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * player.duration;
  }

  /** Two taps: liked (never taken back by more taps), with a heart where they were. In the app only. */
  function likeByTaps(spot: Spot) {
    if (!inTheApp()) return;
    if (!signedIn) return router.push(SIGN_IN);
    burst(spot);
    if (liked) return;
    setLiked(true);
    setLikes((now) => now + 1);
    void likeOnce(clip.id).then((count) => {
      if (typeof count === "number") return setLikes(count);
      setLiked(false);
      setLikes((now) => Math.max(0, now - 1));
      if (count === "sign in") router.push(SIGN_IN);
    });
  }
  const taps = useTaps(
    kind === "VIDEO"
      ? { onTap: onPause, onDoubleTap: likeByTaps, onHold: () => setHeld(true), onRelease: () => setHeld(false) }
      : { onTap: () => setViewing(true), onDoubleTap: likeByTaps },
  );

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

  // A repost shows the clip on this person's profile and to the people who follow them (lib/votes.ts). Taken back, it
  // can be put back at once ("Undo", components/toasts.tsx).
  async function repost() {
    if (!signedIn) return router.push(SIGN_IN);
    const was = { reposted, reposts };
    setReposted(!was.reposted);
    setReposts(was.reposts + (was.reposted ? -1 : 1));
    try {
      const now = await switchRepost();
      if (was.reposted && !now.reposted) {
        toast({
          text: "Repost taken back",
          undo: async () => {
            const back = await switchRepost();
            if (!back.reposted) throw new Error("not reposted again");
          },
        });
      }
    } catch {
      setReposted(was.reposted);
      setReposts(was.reposts);
    }
  }
  /** The site switches the repost: what it says now is shown. */
  async function switchRepost(): Promise<{ reposted: boolean; reposts: number }> {
    const answer = await fetch(`/api/posts/${encodeURIComponent(clip.id)}/repost`, { method: "POST" });
    if (!answer.ok) throw new Error(String(answer.status));
    const now = (await answer.json()) as { reposted: boolean; reposts: number };
    setReposted(now.reposted);
    setReposts(now.reposts);
    return now;
  }

  const name = clip.author.displayName || (clip.author.username ? `@${clip.author.username}` : "Someone");
  const pill = "flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur";
  const done = "flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white";
  const counted = "flex flex-col items-center gap-0.5 text-xs font-semibold";
  return (
    <article data-clip={clip.id} aria-label={`Clip: ${clip.caption.slice(0, 80)}`} className="relative h-full w-full snap-start snap-always overflow-hidden bg-black text-white">
      {/* (the taps, holds and double taps on the clip itself: components/taps.ts) */}
      <div className="absolute inset-0" {...taps}>
        {kind === "IMAGE" ? (
          // eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, already sized and stripped
          <img src={`/media/${clip.media.id}`} alt={clip.media.altText ?? clip.caption} loading={active ? "eager" : "lazy"} draggable={false} className="h-full w-full object-contain" />
        ) : (
          <video
            ref={video}
            src={`/media/${clip.media.id}`}
            className="h-full w-full object-contain"
            playsInline
            loop
            muted={muted}
            preload={active ? "auto" : "metadata"}
            onTimeUpdate={(event) => setClock({ now: event.currentTarget.currentTime, total: event.currentTarget.duration || 0 })}
            aria-label={clip.caption}
          />
        )}
      </div>
      {kind === "IMAGE" ? (
        <button type="button" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-20 focus:rounded focus:bg-black/70 focus:px-3 focus:py-2" onClick={() => setViewing(true)}>
          Open the picture
        </button>
      ) : null}
      <HeartBursts bursts={bursts} onGone={gone} />
      {covered ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/70 p-6 text-center backdrop-blur-2xl" data-covered>
          <p className="font-semibold">This may be upsetting</p>
          <p className="text-sm text-white/85">It shows injury, violence or death.</p>
          <button type="button" className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black" onClick={() => setUncovered(true)}>Show</button>
        </div>
      ) : null}
      {paused && active && clip.media.kind === "VIDEO" && !covered ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/50">
            <svg viewBox="0 0 24 24" className="h-8 w-8" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
          </span>
        </span>
      ) : null}

      <div className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-4 pb-4 pt-16 transition-opacity duration-200 ${held ? "opacity-0" : ""}`}>
        <div className="pointer-events-auto max-w-[calc(100%-4.5rem)]" style={shadow}>
          {clip.answering ? <Answering answering={clip.answering} /> : null}
          <p className="text-sm font-semibold">
            {clip.author.username ? <Link href={`/u/${clip.author.username}`} className="hover:underline"><InlineAvatar person={clip.author} size={28} />{name}</Link> : <><InlineAvatar person={clip.author} size={28} />{name}</>}
            {clip.author.verifiedAs ? <VerifiedMark as={clip.author.verifiedAs} className="h-4 w-4 text-white" /> : null}
            {clip.place ? (
              <>
                {" · "}
                <Link href={`/discover/${clip.place.slug}`} className="hover:underline">{clip.place.name}</Link>
              </>
            ) : null}
            {/* (how long ago is worked out when the page is drawn, on the server and again on the device a moment
                later: the two may differ by a second, and the server's is kept) */}
            <span className="font-normal text-white/80" suppressHydrationWarning> · {timeAgo(new Date(clip.createdAt))}</span>
            {views ? <span className="font-normal text-white/80"> · {viewsWord(views)}</span> : null}
          </p>
          <p className={`mt-1 whitespace-pre-wrap break-words font-serif text-lg leading-snug ${open ? "" : "line-clamp-2"}`} onClick={() => setOpen((now) => !now)}>
            {clip.caption}
          </p>
          <TranslatePost postId={clip.id} language={clip.language} short tone="dark" />
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <Link href={`/post/${clip.id}`} className="font-semibold underline underline-offset-4">
              {clip.claims ? `${clip.claims === 1 ? "1 claim" : `${clip.claims} claims`} and the evidence` : "Open the report"}
            </Link>
            {clip.media.facesBlurred ? <span className="text-white/80">Faces blurred</span> : null}
            {clip.media.edited ? <span className="text-white/80">Edited</span> : null}
            <Link href={`/capture?answer=${clip.id}`} className="font-semibold underline underline-offset-4" data-acts>Answer with a clip</Link>
          </p>
        </div>
      </div>

      <div className={`absolute bottom-4 right-3 flex flex-col items-center gap-2.5 transition-opacity duration-200 ${held ? "pointer-events-none opacity-0" : ""}`}>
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
        <SaveButton look="clip" postId={clip.id} saved={clip.saved} />
        <ShareButton look="clip" path={`/post/${clip.id}`} title={clip.caption.slice(0, 100)} message={`/messages/new?post=${clip.id}`} />
        {/* (not on one's own clip: nobody reports their own) */}
        {clip.mine ? null : (
          <button type="button" className={pill} onClick={() => (signedIn ? onReport() : router.push(SIGN_IN))} aria-label="Report this clip" title="Report" data-acts>
            <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 21V4M6 4h11l-2 4 2 4H6" />
            </svg>
          </button>
        )}
        {/* (a picture has no sound) */}
        {clip.media.kind === "VIDEO" ? (
          <button type="button" className={pill} onClick={onSound} aria-pressed={!muted} aria-label={muted ? "Turn the sound on" : "Turn the sound off"} title={muted ? "Sound on" : "Sound off"}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 10v4h4l5 4V6L8 10z" />
              {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11" />}
            </svg>
          </button>
        ) : null}
        {clip.media.kind === "VIDEO" ? (
          <button type="button" className={`${pill} text-sm font-semibold`} onClick={onSpeed} aria-label={`Speed: ${speedWord(speed)}`} title="Speed">
            {speedWord(speed)}
          </button>
        ) : null}
      </div>
      {kind === "VIDEO" ? (
        <div
          role="slider"
          tabIndex={0}
          aria-label="Where in the video"
          aria-valuemin={0}
          aria-valuemax={Math.round(clock.total)}
          aria-valuenow={Math.round(clock.now)}
          aria-valuetext={`${clockOf(clock.now)} of ${clockOf(clock.total)}`}
          className={`absolute inset-x-0 bottom-0 z-20 h-5 cursor-pointer touch-none transition-opacity duration-200 ${held ? "opacity-0" : ""}`}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture?.(event.pointerId);
            setScrubbing(true);
            seek(event);
          }}
          onPointerMove={(event) => {
            if (scrubbing) seek(event);
          }}
          onPointerUp={() => setScrubbing(false)}
          onPointerCancel={() => setScrubbing(false)}
          onKeyDown={(event) => {
            const player = video.current;
            if (!player || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
            event.preventDefault();
            event.stopPropagation();
            player.currentTime = Math.max(0, Math.min(player.duration || 0, player.currentTime + (event.key === "ArrowRight" ? 5 : -5)));
          }}
        >
          <span className={`absolute inset-x-0 bottom-0 bg-white/25 transition-[height] duration-150 ${scrubbing ? "h-1.5" : "h-0.5"}`}>
            <span ref={bar} className="absolute inset-0 origin-left bg-white" style={{ transform: "scaleX(0)" }} />
          </span>
          {scrubbing ? (
            <span className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded bg-black/60 px-2 py-0.5 font-mono text-xs tabular-nums">
              {clockOf(clock.now)} / {clockOf(clock.total)}
            </span>
          ) : null}
        </div>
      ) : null}
      {viewing ? <PhotoViewer pictures={[{ id: clip.media.id, altText: clip.media.altText }]} start={0} onClose={() => setViewing(false)} /> : null}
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
  const [speed, setSpeed] = useState(1);
  // (where videos are not to play by themselves, each waits to be tapped: components/autoplay.ts)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the choice lives outside React (this device's storage): read once after mounting
    if (!autoplayOn()) setPaused(true);
  }, []);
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
    setPaused(!autoplayOn());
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
  // clip after (components/feed-keys.ts has what is left alone: typing, a window open over the feed, and so on).
  useEffect(
    () =>
      watchFeedKeys({
        space: () => {
          setPaused((now) => !now);
          return true;
        },
        arrow: (down) => {
          const root = scroller.current;
          const to = onScreen.current + (down ? 1 : -1);
          if (!root || to < 0 || to >= count) return false;
          root.scrollTo({ top: to * root.clientHeight, behavior: "smooth" });
          return true;
        },
      }),
    [count],
  );

  /** The feed read again from the top (the first page of it, as it is now), and shown from its first clip. */
  const fromTheTop = useCallback(() => {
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
  }, [place]);

  // the screen refreshed (pulled down at the first clip, or the Clips tab tapped there): read again from the top
  useEffect(() => {
    window.addEventListener(REFRESH, fromTheTop);
    return () => window.removeEventListener(REFRESH, fromTheTop);
  }, [fromTheTop]);

  // A clip this person just posted is sent in the background (lib/outbox): when it has been published, the feed is
  // read again from the top, and it is there.
  const outbox = useOutbox();
  const published = outbox ? outbox.filter((item) => item.state === "sent").length : null;
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (published === null) return;
    if (seen.current !== null && published > seen.current) fromTheTop();
    seen.current = published;
  }, [published, fromTheTop]);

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
                speed={speed}
                commentsOpen={opened?.what === "comments" && (beside || opened.id === clip.id)}
                onPause={() => setPaused((now) => !now)}
                onSound={() => setMuted((now) => !now)}
                onSpeed={() => setSpeed(nextSpeed)}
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
