"use client";

// The clips: a screen of their own (the owner, 22 October 2026), opened by tapping a short video on Home. One picture
// or short video to a screen, the next a swipe up, more fetched as the end comes near (lib/clips/index.ts). A video on the
// screen plays, without sound until the watcher asks for it; the others wait.
//
// The feeds lie side by side (lib/clips/genres.ts): For you, Following, then the genres the watcher chose while setting up
// (or all of them). A swipe to the left or the right goes to the feed beside, round and round, either way: there is no
// end to stop at (the owner: "an endless horizontal scroll that's back and forth"). The clips themselves still go up
// and down, so the two directions never mix. The feeds' names ride along the top, the one being watched in the middle;
// tapping a name beside it goes there too. At the top left, Home; at the top right, search.
//
// On each clip, down its LEFT side (the owner's place for it, 22 October 2026), what the owner's spec of 29 October 2026
// puts in it: who made it, "I saw this too", its sources (what is known about it, on its page), comments, share, save,
// a small like, and "…" (repost, answer with a clip, speed, the whole report, report it, feedback). Its words along the foot: who, what it shows,
// where and when. Sound on and off at the right. A like is one tap: the white heart turns red, and liking on through a
// visit turns new hearts a little pinker (components/clips/heart-burst.tsx).
//
// On the clip itself: a tap pauses a video and plays it again; a finger held on it pauses it while it is held (and
// what is drawn over it fades away); two taps like it, with a heart where they were; a tap on a picture opens it full
// screen. Along the foot of a video, the bar of how far it has played: it can be dragged. On a keyboard the space bar
// pauses and plays, the up and down arrows go from clip to clip, the left and right ones from feed to feed. On a wide
// screen the comments open as a second column beside the clip.
//
// Anyone may watch and read the comments. Liking, commenting, reposting and reporting are the app's (the website is
// for looking around: components/shell/app-only.tsx). Its claims and their evidence are on its own page, one tap away.
import { useLang, useT } from "@/components/shell/language";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";

import { Avatar } from "@/components/people/avatar";
import { notInterestedAction } from "@/app/actions";
import { saveCopy } from "@/components/posts/save-copy";
import { setCaptions, useCaptions } from "@/components/media/captions";
import { ClipCommentsBeside, ClipReport, CommentsSheet, SHEET_PART } from "@/components/clips/clip-panels";
import { SourceLabels } from "@/components/posts/credibility";
import { watchFeedKeys } from "@/components/clips/feed-keys";
import { autoplayOn } from "@/components/feed/autoplay";
import { HeartBursts, LikeHeart, inTheApp, likeOnce, noteLike, useBursts } from "@/components/clips/heart-burst";
import { useOutbox } from "@/components/composer/outbox";
import { PhotoViewer } from "@/components/media/photo-viewer";
import { REFRESH } from "@/components/shell/pull-to-refresh";
import { SaveButton } from "@/components/posts/save-button";
import { ShareButton, shareWarning } from "@/components/posts/share-button";
import { StatusLabel } from "@/components/posts/status-label";
import { DevelopingMark } from "@/components/posts/developing-mark";
import { metresFrom, placePoint, positionAllowed } from "@/components/camera/near";
import { noteWatched } from "@/components/posts/watched";
import { calmOn, useCalm } from "@/components/settings/calm";
import { useTaps, type Spot } from "@/components/media/taps";
import { toast } from "@/components/shell/toasts";
import { TranslatePost } from "@/components/posts/translate-post";
import { VerifiedMark } from "@/components/people/verified-mark";
import { useViewer } from "@/components/shell/signed-in";
import { clockOf } from "@/lib/media/camera";
import type { ClipCard, ClipPage } from "@/lib/clips";
import { timeAgo, viewsWord } from "@/lib/site/format";
import { GENRES, sectionAfter, type Section } from "@/lib/clips/genres";
import { nextSpeed, speedWord } from "@/components/media/speed";
import { setClear, useClear } from "@/components/clips/clear-mode";

const shadow = { textShadow: "0 1px 3px rgba(0,0,0,0.8)" } as const;
/** The clips counted as watched on this page: each once, however often it comes back onto the screen. */
const watched = new Set<string>();
/** How long a clip is on the screen (and a video playing) before it counts as watched. */
const WATCHED_MS = 2000;
const SIGN_IN = "/signin?callbackUrl=%2Fclips";
/** A screen wide enough for the comments to stand beside the clip, not over it. */
const ROOM_BESIDE = "(min-width: 1024px)";
/** How far a finger goes to the side (a share of the screen's width) before letting go takes it to the next feed. */
const SIDE_ENOUGH = 0.22;

function watchWidth(changed: () => void) {
  const query = window.matchMedia(ROOM_BESIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

/** How fast the videos may play: chosen in the "…" menu, the next each time, round again. */
const genreLabel = (id: string | null) => GENRES.find((genre) => genre.id === id)?.label ?? null;

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
/** A button down the side of a clip: its picture, and its number under it. */
const RAIL = "flex flex-col items-center gap-1 text-xs font-semibold";
const RAIL_ICON = "flex h-11 w-11 items-center justify-center rounded-full";

type ClipProps = {
  clip: ClipCard;
  /** The feed it is shown in (For you, Following, a genre): a genre's own feed does not name it on each clip. */
  feed: string;
  active: boolean;
  /** Stopped by the watcher (a tap on it, or the space bar). Only the clip on the screen can be. */
  paused: boolean;
  muted: boolean;
  /** How fast the videos play (SPEEDS): the watcher's choice, for every clip while the clips are open. */
  speed: number;
  commentsOpen: boolean;
  /** Its comments are open in the sheet from the foot of a phone's screen: the clip shrinks into the space above it. */
  docked?: boolean;
  onPause: () => void;
  onSound: () => void;
  onSpeed: () => void;
  onComments: () => void;
  onReport: () => void;
  signedIn: boolean;
};

/** What a clip made as an answer answers (it quotes it), unless that is gone or by someone the watcher muted or blocked. */
function Answering({ answering }: { answering: NonNullable<ClipCard["answering"]> }) {
  const t = useT();
  const viewer = useViewer();
  const kept = answering.authorId !== null && Boolean(viewer?.quiet.includes(answering.authorId));
  const said = answering.gone ? t("Answering a post since {when}", { when: t(answering.gone) }) : kept || !answering.id ? t("Answering a post by someone you muted or blocked") : null;
  return (
    <p className="mb-1 flex items-center gap-2 text-sm font-semibold">
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true" {...stroke}><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2" /></svg>
      {said ?? <Link href={`/post/${answering.id}`} className="underline underline-offset-4">{answering.clip ? t("Answering {who}’s clip", { who: answering.by }) : t("Answering {who}", { who: answering.by })}</Link>}
    </p>
  );
}

/** The "…" beside a clip: what is not on its side, in a window from the foot of the screen. */
function More({ clip, reposted, speed, signedIn, onRepost, onSpeed, onReport }: { clip: ClipCard; reposted: boolean; speed: number; signedIn: boolean; onRepost: () => void; onSpeed: () => void; onReport: () => void }) {
  const t = useT();
  const captions = useCaptions();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const router = useRouter();
  const row = "flex h-12 w-full items-center gap-3 rounded-lg px-3 text-left hover:bg-surface";
  const then = (act: () => void) => () => {
    dialog.current?.close();
    act();
  };
  // (a clip that is not confirmed asks before it is reposted, as before it is shared: components/posts/share-button.tsx)
  const warning = shareWarning(clip.status, clip.stance, "Repost", t);
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" className={RAIL} style={shadow} onClick={() => dialog.current?.showModal()} aria-label={t("More")} aria-haspopup="dialog" title={t("More")}>
        <span className={RAIL_ICON}>
          <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
        </span>
      </button>
      <dialog ref={dialog} aria-labelledby={heading} onClick={(event) => event.target === dialog.current && dialog.current?.close()} onClose={() => setAsking(false)} className="m-auto mb-0 w-full max-w-md rounded-t-2xl bg-raised p-0 text-ink shadow-2xl backdrop:bg-black/60 sm:mb-auto sm:rounded-2xl">
        <div className="p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <h2 id={heading} className="truncate px-3 pb-1 pt-2 text-sm font-semibold text-ink-soft">{clip.caption}</h2>
          {asking && warning ? (
            <div className="grid gap-2 p-2" data-share-warning>
              <p className="font-semibold">{warning}</p>
              <button type="button" className="button w-full" onClick={then(onRepost)} autoFocus>{t("Repost anyway")}</button>
              <Link href={`/post/${clip.id}#context`} className="button button-quiet w-full" onClick={() => dialog.current?.close()}>{t("See what is known")}</Link>
              <button type="button" className="button button-quiet w-full" onClick={() => setAsking(false)}>{t("Back")}</button>
            </div>
          ) : (
            <ul>
              {clip.mine ? null : (
                <li data-acts>
                  <button type="button" className={row} onClick={!reposted && warning ? () => setAsking(true) : then(onRepost)} aria-pressed={reposted}>
                    <svg viewBox="0 0 24 24" className="h-5 w-5 text-ink-soft" aria-hidden="true" {...stroke}><path d="M4 12V9a2 2 0 0 1 2-2h12M15 4l3 3-3 3M20 12v3a2 2 0 0 1-2 2H6M9 20l-3-3 3-3" /></svg>
                    {reposted ? t("Take back your repost") : t("Repost")}
                  </button>
                </li>
              )}
              <li data-acts>
                <Link href={`/capture?answer=${clip.id}`} className={row} onClick={() => dialog.current?.close()}>
                  <svg viewBox="0 0 24 24" className="h-5 w-5 text-ink-soft" aria-hidden="true" {...stroke}><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2" /></svg>
                  {t("Respond with footage")}
                </Link>
              </li>
              {clip.mayCopy && signedIn ? (
                <li data-acts>
                  <button type="button" className={row} onClick={then(() => void saveCopy(clip.id))}>
                    <svg viewBox="0 0 24 24" className="h-5 w-5 text-ink-soft" aria-hidden="true" {...stroke}><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></svg>
                    {t("Save a copy")}
                  </button>
                </li>
              ) : null}
              {clip.mine || !signedIn ? null : (
                <li data-acts>
                  <button type="button" className={row} onClick={then(() => void notInterestedAction(clip.id).then(() => toast({ text: t("You will not see this clip again") })))}>
                    <svg viewBox="0 0 24 24" className="h-5 w-5 text-ink-soft" aria-hidden="true" {...stroke}><circle cx="12" cy="12" r="9" /><path d="M6 6l12 12" /></svg>
                    {t("Not interested")}
                  </button>
                </li>
              )}
              {clip.media.words || clip.media.autoWords ? (
                <li>
                  <button type="button" className={row} onClick={() => setCaptions(!captions)} aria-pressed={captions}>
                    <svg viewBox="0 0 24 24" className="h-5 w-5 text-ink-soft" aria-hidden="true" {...stroke}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3" /></svg>
                    {t("Captions")} <span className="ml-auto font-semibold">{captions ? t("On") : t("Off")}</span>
                  </button>
                </li>
              ) : null}
              {clip.media.kind === "VIDEO" ? (
                <li>
                  <button type="button" className={row} onClick={onSpeed} aria-label={t("Speed: {speed}. Change it", { speed: speedWord(speed) })}>
                    <svg viewBox="0 0 24 24" className="h-5 w-5 text-ink-soft" aria-hidden="true" {...stroke}><path d="M12 4a9 9 0 1 0 9 9M12 13l5-5" /></svg>
                    {t("Speed")} <span className="ml-auto font-mono font-semibold">{speedWord(speed)}</span>
                  </button>
                </li>
              ) : null}
              {/* (as TikTok's clear display: the clip alone, until "Leave clear mode") */}
              <li>
                <button type="button" className={row} onClick={() => { dialog.current?.close(); setClear(true); }} data-clear-mode>
                  <svg viewBox="0 0 24 24" className="h-5 w-5 text-ink-soft" aria-hidden="true" {...stroke}><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /></svg>
                  {t("Clear mode")}
                </button>
              </li>
              {/* (its page, with its claims and their evidence, is its label's and Sources' down the side: a third way to it
                  here went on 7 November 2026, the owner) */}
              <li>
                <Link href="/feedback" className={row} onClick={() => dialog.current?.close()}>
                  <svg viewBox="0 0 24 24" className="h-5 w-5 text-ink-soft" aria-hidden="true" {...stroke}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12zM9 10h6M9 13.5h4" /></svg>
                  {t("Give feedback")}
                </Link>
              </li>
              {clip.mine ? null : (
                <li data-acts>
                  <button type="button" className={`${row} text-danger`} onClick={then(() => (signedIn ? onReport() : router.push(SIGN_IN)))}>
                    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" {...stroke}><path d="M6 21V4M6 4h11l-2 4 2 4H6" /></svg>
                    {t("Report this clip")}
                  </button>
                </li>
              )}
              <li className="mt-1 border-t border-rule pt-1">
                <button type="button" className={`${row} justify-center font-semibold`} onClick={() => dialog.current?.close()}>{t("Cancel")}</button>
              </li>
            </ul>
          )}
        </div>
      </dialog>
    </>
  );
}

function Clip({ clip, feed, active, paused, muted, speed, commentsOpen, docked = false, onPause, onSound, onSpeed, onComments, onReport, signedIn }: ClipProps) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  // (words its reporter put on it: shown unless switched off, components/media/captions.ts)
  const captions = useCaptions();
  // (set on the video as the default too, which it keeps when it loads its source again)
  useEffect(() => {
    if (!video.current) return;
    video.current.defaultPlaybackRate = speed;
    video.current.playbackRate = speed;
  }, [speed]);
  const [liked, setLiked] = useState(clip.liked);
  const [likes, setLikes] = useState(clip.likes);
  /** Changes with each like given here: the heart pops, and small hearts float up from it. */
  const [fresh, setFresh] = useState(0);
  const [reposted, setReposted] = useState(clip.reposted);
  /** "I saw this too": whether the watcher says so, and how many do (lib/posts/corroboration.ts). */
  const [saw, setSaw] = useState({ said: clip.corroborated, witnesses: clip.witnesses });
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
  /** An upsetting clip, covered until the watcher chooses to see it (components/posts/sensitive-cover.tsx has the rule). */
  const viewer = useViewer();
  const calm = useCalm();
  const [uncovered, setUncovered] = useState(false);
  const covered = clip.sensitive && !uncovered && (viewer?.coverSensitive !== false || calm);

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

  // watched: two seconds on the screen (a video playing then), once a page; only the number goes up (lib/clips/index.ts)
  useEffect(() => {
    if (!active || watched.has(clip.id)) return;
    const timer = setTimeout(() => {
      if (watched.has(clip.id) || (kind === "VIDEO" && (video.current?.paused ?? true))) return;
      watched.add(clip.id);
      noteWatched(clip.id, clip.caption);   // (for this phone alone: components/posts/watched.tsx)
      void fetch(`/api/posts/${encodeURIComponent(clip.id)}/view`, { method: "POST" })
        .then((answer) => (answer.ok ? (answer.json() as Promise<{ views: number }>) : null))
        .then((now) => {
          if (now) setViews(now.views);
        })
        .catch(() => undefined);
    }, WATCHED_MS);
    return () => clearTimeout(timer);
  }, [active, clip.id, clip.caption, kind]);

  /** Moves the video to where the bar was touched. */
  function seek(event: PointerEvent<HTMLDivElement>) {
    const player = video.current;
    if (!player || !(player.duration > 0)) return;
    const box = event.currentTarget.getBoundingClientRect();
    player.currentTime = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * player.duration;
  }

  /** A like given: the heart pops, small hearts float up, and the visit counts one more (the hearts' pink). */
  function given() {
    noteLike();
    setFresh((now) => now + 1);
  }

  /** Two taps: liked (never taken back by more taps), with a heart where they were. In the app only. */
  function likeByTaps(spot: Spot) {
    if (!inTheApp()) return;
    if (!signedIn) return router.push(SIGN_IN);
    burst(spot);
    if (liked) return;
    setLiked(true);
    setLikes((now) => now + 1);
    given();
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
    if (!was.liked) given();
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

  // "I saw this too": counts towards how well supported it is, never its label. When the phone already lets the site
  // know where it is, it works out how near the clip's place the watcher is, and only that distance is sent.
  async function corroborate() {
    if (!signedIn) return router.push(SIGN_IN);
    const was = saw;
    setSaw({ said: !was.said, witnesses: was.witnesses + (was.said ? -1 : 1) });
    try {
      const distance = !was.said && clip.place && (await positionAllowed()) ? await metresFrom(await placePoint(clip.place.name)) : null;
      const answer = await fetch(`/api/posts/${encodeURIComponent(clip.id)}/corroborate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ distance }) });
      if (!answer.ok) throw new Error(String(answer.status));
      const now = (await answer.json()) as { said: boolean; witnesses: number };
      setSaw({ said: now.said, witnesses: now.witnesses });
      if (now.said) toast({ text: t("Thank you: that counts towards how well supported it is") });
    } catch {
      setSaw(was);
    }
  }

  // A repost shows the clip on this person's profile and to the people who follow them (lib/posts/votes.ts). Taken back, it
  // can be put back at once ("Undo", components/shell/toasts.tsx).
  async function repost() {
    if (!signedIn) return router.push(SIGN_IN);
    const was = reposted;
    setReposted(!was);
    try {
      const now = await switchRepost();
      if (was && !now.reposted) {
        toast({
          text: t("Repost taken back"),
          undo: async () => {
            const back = await switchRepost();
            if (!back.reposted) throw new Error("not reposted again");
          },
        });
      } else if (now.reposted) toast({ text: t("Reposted: it is on your profile now") });
    } catch {
      setReposted(was);
    }
  }
  /** The site switches the repost: what it says now is shown. */
  async function switchRepost(): Promise<{ reposted: boolean; reposts: number }> {
    const answer = await fetch(`/api/posts/${encodeURIComponent(clip.id)}/repost`, { method: "POST" });
    if (!answer.ok) throw new Error(String(answer.status));
    const now = (await answer.json()) as { reposted: boolean; reposts: number };
    setReposted(now.reposted);
    return now;
  }

  const name = clip.author.displayName || (clip.author.username ? `@${clip.author.username}` : t("Someone"));
  const happened = clip.happenedAt ? new Date(clip.happenedAt) : null;
  const genre = clip.genre === feed ? null : genreLabel(clip.genre);
  const fade = `transition-opacity duration-200 ${held || docked ? "pointer-events-none opacity-0" : ""}`;
  return (
    <article data-clip={clip.id} aria-label={`Clip: ${clip.caption.slice(0, 80)}`} className="relative h-full w-full touch-pan-y snap-start snap-always overflow-hidden bg-black text-white">
      {/* (the taps, holds and double taps on the clip itself: components/media/taps.ts) */}
      {/* (with its comments open on a phone, it shrinks into the space above their sheet, and goes on playing) */}
      <div className="absolute inset-0 origin-top transition-transform duration-200" style={docked ? { transform: `scale(${(1 - SHEET_PART).toFixed(2)})` } : undefined} {...taps}>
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
          >
            {/* (captions and labels its reporter put on it, shown unless switched off: components/media/captions.ts) */}
            {clip.media.words || clip.media.autoWords ? <track key={String(captions)} kind="captions" src={`/media/${clip.media.id}/words`} srcLang="en" label={clip.media.words ? t("Words by the reporter") : t("Automatic captions")} default={captions} /> : null}
          </video>
        )}
      </div>
      {kind === "IMAGE" ? (
        <button type="button" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-16 focus:z-20 focus:rounded focus:bg-black/70 focus:px-3 focus:py-2" onClick={() => setViewing(true)}>
          {t("Open the picture")}
        </button>
      ) : null}
      <HeartBursts bursts={bursts} onGone={gone} colour />
      {covered ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/70 p-6 text-center" data-covered>
          <p className="font-semibold">{t("This may be upsetting")}</p>
          <p className="text-sm text-white/85">{t("It shows injury, violence or death.")}</p>
          <button type="button" className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black" onClick={() => setUncovered(true)}>{t("Show")}</button>
        </div>
      ) : null}
      {paused && active && clip.media.kind === "VIDEO" && !covered ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/50">
            <svg viewBox="0 0 24 24" className="h-8 w-8" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
          </span>
        </span>
      ) : null}

      {/* its words, along the foot: who, what it shows, where and when */}
      <div className={`pointer-events-none absolute inset-x-0 bottom-0 bg-black/60 px-4 pb-6 pt-4 ${fade}`} data-clip-chrome>
        <div className="pointer-events-auto mr-12" style={shadow}>
          {clip.answering ? <Answering answering={clip.answering} /> : null}
          <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
            {clip.author.username ? <Link href={`/u/${clip.author.username}`} className="hover:underline">{name}</Link> : name}
            {clip.author.verifiedAs ? <VerifiedMark as={clip.author.verifiedAs} className="h-4 w-4 text-white" /> : null}
          </p>
          {/* (its label, right under the name: the owner's spec, "status label right under the username") */}
          <p className="mt-1 flex flex-wrap items-center gap-2">
            <StatusLabel tone="dark" status={clip.status} stance={clip.stance} href={`/post/${clip.id}#context`} />
            {clip.developing ? <DevelopingMark tone="dark" /> : null}
          </p>
          {/* (who reported it, firsthand or not, where it was recorded, whether it was made with AI, context a moderator
              added: lib/posts/credibility.ts) */}
          <SourceLabels tone="dark" className="mt-1" verifiedAs={clip.author.verifiedAs} ai={clip.aiMade} context={clip.context} status={clip.status} stance={clip.stance} capture={clip.capture} />
          <p className={`mt-1 whitespace-pre-wrap break-words font-display text-lg leading-snug ${open ? "" : "line-clamp-2"}`} onClick={() => setOpen((now) => !now)}>
            {clip.caption}
          </p>
          <TranslatePost postId={clip.id} language={clip.language} short tone="dark" />
          {/* (where and when, as the reporter says: the time it happened, or else the time it was posted) */}
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-white/85" suppressHydrationWarning>
            {clip.place ? (
              <Link href={`/discover/${clip.place.slug}`} className="inline-flex items-center gap-1 font-semibold text-white hover:underline">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true" {...stroke}><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
                {clip.place.name}
              </Link>
            ) : null}
            {/* (worked out when the page is drawn, on the server and again on the device a moment later: the two may
                differ by a second, and the server's is kept) */}
            <span>{happened ? t("Happened {when}", { when: timeAgo(happened, new Date(), lang) }) : timeAgo(new Date(clip.createdAt), new Date(), lang)}</span>
            {views ? <span data-counts>{viewsWord(views)}</span> : null}
          </p>
          {genre || clip.media.facesBlurred || clip.media.edited ? (
            <p className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
              {genre ? <span className="rounded-full bg-white/20 px-2 py-1">{genre}</span> : null}
              {clip.media.facesBlurred ? <span className="rounded-full bg-white/20 px-2 py-1">{t("Faces blurred")}</span> : null}
              {clip.media.edited ? <span className="rounded-full bg-white/20 px-2 py-1">{t("Edited")}</span> : null}
            </p>
          ) : null}
        </div>
      </div>

      {/* down its left side: who made it, "I saw this too", sources, comments, share, save, a small like, "…" */}
      <div className={`absolute bottom-48 left-2 flex flex-col items-center gap-3 ${fade}`} data-clip-chrome>
        {clip.author.username ? (
          <Link href={`/u/${clip.author.username}`} aria-label={`${name}'s profile`} title={name} className="mb-1 rounded-full border-2 border-white shadow">
            <Avatar person={clip.author} size={44} />
          </Link>
        ) : (
          <span className="mb-1 rounded-full border-2 border-white"><Avatar person={clip.author} size={44} /></span>
        )}
        {/* (not on one's own report, nor on an opinion: nobody witnesses a view) */}
        {clip.mine || clip.stance === "OPINION" ? null : (
          <button type="button" className={RAIL} style={shadow} onClick={() => void corroborate()} aria-pressed={saw.said} aria-label={saw.said ? t("You saw this: take it back") : t("I saw this too")} title={t("I saw this too")} data-acts>
            <span className={`${RAIL_ICON} ${saw.said ? "bg-white/25" : ""}`}>
              <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true" {...stroke}>
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" fill={saw.said ? "currentColor" : "none"} />
              </svg>
            </span>
            {/* (only what there is) */}
            {saw.witnesses || null}
          </button>
        )}
        <Link href={`/post/${clip.id}#context`} className={RAIL} style={shadow} aria-label={t("Sources and context")} title={t("Sources")}>
          <span className={RAIL_ICON}>
            <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true" {...stroke}>
              <path d="M6 3h9l4 4v14H6zM14 3v5h5" />
              <path d="M9 14l2 2 4-4" />
            </svg>
          </span>
          {t("Sources")}
        </Link>
        <button type="button" className={RAIL} style={shadow} onClick={onComments} aria-label={t("Comments")} aria-expanded={commentsOpen}>
          <span className={RAIL_ICON}>
            <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true" {...stroke}><path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" /></svg>
          </span>
          {clip.comments || null}
        </button>
        <ShareButton look="clip" path={`/post/${clip.id}`} title={clip.caption.slice(0, 100)} message={`/messages/new?post=${clip.id}`} status={clip.status} stance={clip.stance} />
        <SaveButton look="clip" postId={clip.id} saved={clip.saved} />
        {/* (a like is kept, small: popularity never decides what is true) */}
        <button type="button" className={`${RAIL} text-xs`} style={shadow} onClick={() => void like()} aria-pressed={liked} aria-label={liked ? t("Take back your like") : t("Like")} data-acts>
          <span className="flex h-9 w-9 items-center justify-center rounded-full"><span className="inline-flex scale-75"><LikeHeart liked={liked} fresh={fresh} /></span></span>
          {/* (only what there is: no "0" under every new clip) */}
          {likes ? <span data-counts>{likes}</span> : null}
        </button>
        <More clip={clip} reposted={reposted} speed={speed} signedIn={signedIn} onRepost={() => void repost()} onSpeed={onSpeed} onReport={onReport} />
      </div>

      {/* (a picture has no sound) */}
      {clip.media.kind === "VIDEO" ? (
        <button type="button" className={`absolute bottom-48 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 ${fade}`} data-clip-chrome onClick={onSound} aria-pressed={!muted} aria-label={muted ? t("Turn the sound on") : t("Turn the sound off")} title={muted ? t("Sound on") : t("Sound off")}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" {...stroke}>
            <path d="M4 10v4h4l5 4V6L8 10z" />
            {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11" />}
          </svg>
        </button>
      ) : null}
      {kind === "VIDEO" ? (
        <div
          role="slider"
          tabIndex={0}
          aria-label={t("Where in the video")}
          aria-valuemin={0}
          aria-valuemax={Math.round(clock.total)}
          aria-valuenow={Math.round(clock.now)}
          aria-valuetext={`${clockOf(clock.now)} of ${clockOf(clock.total)}`}
          className={`absolute inset-x-0 bottom-0 z-20 h-5 cursor-pointer touch-none transition-opacity duration-200 ${held ? "opacity-0" : ""}`}
          onPointerDown={(event) => {
            event.stopPropagation();   // (dragging the bar is not swiping to another feed)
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
            <span className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded bg-black/60 px-2 py-1 font-mono text-xs tabular-nums">
              {clockOf(clock.now)} / {clockOf(clock.total)}
            </span>
          ) : null}
        </div>
      ) : null}
      {viewing ? <PhotoViewer pictures={[{ id: clip.media.id, altText: clip.media.altText }]} start={0} onClose={() => setViewing(false)} /> : null}
    </article>
  );
}

/** The panel opened over the clips: a clip's comments, or the form to report it. */
type Opened = { what: "comments" | "report"; id: string } | null;

/** What an empty feed says, and what the watcher can do about it. */
function Empty({ page, section, signedIn }: { page: ClipPage; section: Section; signedIn: boolean }) {
  const t = useT();
  const said =
    page.empty === "sign in"
      ? { text: section.id === "local" ? t("Sign in to see the clips from your place.") : t("Sign in to see clips from the people and places you follow."), href: SIGN_IN, act: t("Sign in") }
      : page.empty === "no place"
        ? { text: t("Choose your place, and the clips from it are here."), href: "/settings#settings-profile", act: t("Choose your place") }
        : page.empty === "nothing followed"
          ? { text: t("Follow people and places, and their clips are here."), href: "/search", act: t("Find people to follow") }
          : { text: section.id === "foryou" ? t("No clips yet.") : t("No {genre} clips yet.", { genre: t(section.label) }), href: "/capture", act: t("Record one") };
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center" data-clips-empty>
      <p className="text-lg">{said.text}</p>
      {/* (signing in and recording are the app's; on the website, nothing to press) */}
      <Link href={said.href} className={`rounded-full bg-white px-6 py-2 font-semibold text-black ${signedIn || said.href === SIGN_IN ? "" : "hidden"}`} data-acts>{said.act}</Link>
    </div>
  );
}

/**
 * One feed: its clips, one to a screen, up and down. `initial`: what is already known of it (its first page, or what
 * it held when it was last left); `onKept` hears what it holds as it changes, so that coming back to it finds it as it
 * was. The comments panel belongs to the screen, which shows them beside or over the clip.
 */
function SectionFeed({ section, initial, signedIn, place, muted, speed, paused, setPaused, onSound, onSpeed, opened, setOpened, onKept, wide, counted }: {
  section: Section;
  initial: { page: ClipPage; at: number } | null;
  signedIn: boolean;
  place: string | null;
  muted: boolean;
  speed: number;
  paused: boolean;
  setPaused: (paused: boolean | ((now: boolean) => boolean)) => void;
  onSound: () => void;
  onSpeed: () => void;
  opened: Opened;
  setOpened: (opened: Opened | ((now: Opened) => Opened)) => void;
  onKept: (kept: { page: ClipPage; at: number; shown: ClipCard | null }) => void;
  wide: boolean;
  /** How many comments the panel last read on a clip, where that is newer than the page's. */
  counted: Readonly<Record<string, number>>;
}) {
  const t = useT();
  const scroller = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<ClipPage | null>(initial?.page ?? null);
  const [at, setAt] = useState(initial?.at ?? 0);
  const onScreen = useRef(initial?.at ?? 0);   // (the same, for what is asked between one drawing of the page and the next)
  const fetching = useRef(false);
  const query = useCallback((after: string | null) => `/api/clips?${new URLSearchParams({ section: section.id, ...(after ? { after } : {}), ...(place ? { place } : {}) })}`, [section.id, place]);

  // (a feed not known yet is read at once)
  useEffect(() => {
    if (page) return;
    let gone = false;
    void fetch(query(null), { cache: "no-store" })
      .then((answer) => (answer.ok ? (answer.json() as Promise<ClipPage>) : null))
      .then((first) => {
        if (!gone) setPage(first ?? { clips: [], next: null });
      })
      .catch(() => {
        if (!gone) setPage({ clips: [], next: null });
      });
    return () => {
      gone = true;
    };
  }, [page, query]);

  // (what it holds, told to the screen each time it changes)
  useEffect(() => {
    if (page) onKept({ page, at, shown: page.clips[Math.min(at, page.clips.length - 1)] ?? null });
  }, [page, at, onKept]);

  // (coming back to it: where the watcher was)
  const placed = useRef(false);
  useEffect(() => {
    if (placed.current || !page || !scroller.current) return;
    placed.current = true;
    if (at > 0) scroller.current.scrollTo({ top: at * scroller.current.clientHeight });
  }, [page, at]);

  /** The clip that has come onto the screen: it plays, whatever was paused before. */
  const arrived = useCallback(
    (index: number) => {
      if (onScreen.current === index) return;
      onScreen.current = index;
      setAt(index);
      setPaused(!autoplayOn());
    },
    [setPaused],
  );

  const after = page?.next ?? null;
  // (a teen's account has no endless scrolling: more comes when they ask for it, lib/accounts/teens.ts)
  const teen = useViewer()?.teen === true;
  const more = useCallback(async () => {
    if (!after || fetching.current) return;
    fetching.current = true;
    try {
      const answer = await fetch(query(after), { cache: "no-store" });
      if (!answer.ok) return;
      const next = (await answer.json()) as ClipPage;
      setPage((have) => (have ? { clips: [...have.clips, ...next.clips.filter((clip) => !have.clips.some((other) => other.id === clip.id))], next: next.next } : next));
    } catch {
      /* no connection just now: asked again when the watcher scrolls on */
    } finally {
      fetching.current = false;
    }
  }, [after, query]);

  // Which clip is on the screen. And as the watcher comes within two of the last one fetched, more are fetched, so the
  // scroll never stops at a wall.
  const count = page?.clips.length ?? 0;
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
          if (index >= count - 2 && !teen) void more();
        }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-index]").forEach((slot) => watcher.observe(slot));
    return () => watcher.disconnect();
  }, [count, more, arrived, teen]);

  // On a keyboard: the space bar pauses and plays the clip on the screen; the up and down arrows go to the clip
  // before and the clip after (components/clips/feed-keys.ts has what is left alone).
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
    [count, setPaused],
  );

  /** The feed read again from the top (the first page of it, as it is now), and shown from its first clip. */
  const fromTheTop = useCallback(() => {
    void fetch(query(null), { cache: "no-store" })
      .then((answer) => (answer.ok ? (answer.json() as Promise<ClipPage>) : null))
      .then((first) => {
        if (!first) return;
        setPage(first);
        onScreen.current = 0;
        setAt(0);
        scroller.current?.scrollTo({ top: 0 });
      })
      .catch(() => undefined);
  }, [query]);

  // the screen refreshed (pulled down at the first clip): read again from the top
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

  if (!page) {
    return (
      <div className="flex h-full items-center justify-center" aria-busy="true">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" />
        <span className="sr-only">Loading {section.label}</span>
      </div>
    );
  }
  if (page.clips.length === 0) return <Empty page={page} section={section} signedIn={signedIn} />;
  const beside = wide && opened?.what === "comments";
  return (
    <div ref={scroller} data-clips data-serious className="h-full snap-y snap-mandatory overflow-y-auto overscroll-contain md:mx-auto md:max-w-md" style={{ touchAction: "pan-y" }}>
      {page.clips.map((clip, index) => (
        <div key={clip.id} data-index={index} className="h-full">
          <Clip
            clip={counted[clip.id] === undefined || counted[clip.id] === clip.comments ? clip : { ...clip, comments: counted[clip.id] }}
            feed={section.id}
            active={index === at}
            paused={index === at && paused}
            muted={muted}
            speed={speed}
            commentsOpen={opened?.what === "comments" && (beside || opened.id === clip.id)}
            docked={!wide && opened?.what === "comments" && opened.id === clip.id}
            onPause={() => setPaused((now) => !now)}
            onSound={onSound}
            onSpeed={onSpeed}
            onComments={() => setOpened((now) => (wide && now?.what === "comments" ? null : { what: "comments", id: clip.id }))}
            onReport={() => setOpened({ what: "report", id: clip.id })}
            signedIn={signedIn}
          />
        </div>
      ))}
      {teen && after ? (
        <div className="flex h-full snap-start items-center justify-center bg-black">
          <button type="button" className="button" onClick={() => void more()}>{t("Show more")}</button>
        </div>
      ) : null}
    </div>
  );
}

/** A feed beside the one being watched, while a finger takes the screen across to it: its name. */
function Beside({ section }: { section: Section }) {
  const t = useT();
  return (
    <div className="flex h-full items-center justify-center bg-black">
      <p className="text-2xl font-semibold text-white/80">{t(section.label)}</p>
    </div>
  );
}

/** The width of each feed's name along the top, in pixels: the names move with the finger by this much a feed. */
const NAME_WIDTH = 112;

export function ClipFeed({ sections, at: first, initial, signedIn, place = null }: { sections: Section[]; at: number; initial: ClipPage; signedIn: boolean; place?: string | null }) {
  const t = useT();
  const [at, setAt] = useState(first);
  const clear = useClear();
  useEffect(() => () => setClear(false), []);
  const section = sections[at];
  const [paused, setPaused] = useState(false);
  // (in Calm mode nothing plays by itself: each clip waits for a tap, components/settings/calm.tsx)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the choice is kept on this device: read once after mounting
    if (calmOn()) setPaused(true);
  }, []);
  const [muted, setMuted] = useState(true);
  const [speed, setSpeed] = useState(1);
  // (where videos are not to play by themselves, each waits to be tapped: components/feed/autoplay.ts)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the choice lives outside React (this device's storage): read once after mounting
    if (!autoplayOn()) setPaused(true);
  }, []);
  const [opened, setOpened] = useState<Opened>(null);
  const wide = useSyncExternalStore(watchWidth, () => window.matchMedia(ROOM_BESIDE).matches, () => false);
  const close = useCallback(() => setOpened(null), []);

  /** What each feed held when it was last watched, and where the watcher was in it: coming back finds it so. */
  const kept = useRef(new Map<string, { page: ClipPage; at: number; shown: ClipCard | null }>([[sections[first].id, { page: initial, at: 0, shown: initial.clips[0] ?? null }]]));
  const [shown, setShown] = useState<ClipCard | null>(initial.clips[0] ?? null);
  /** What the feed being watched starts from: what it held when last left (read as the watcher goes to it), or nothing. */
  const [entry, setEntry] = useState<{ page: ClipPage; at: number } | null>({ page: initial, at: 0 });
  const atNow = useRef(first);
  const onKept = useCallback(
    (now: { page: ClipPage; at: number; shown: ClipCard | null }) => {
      kept.current.set(section.id, now);
      setShown(now.shown);
    },
    [section.id],
  );
  // (the comments panel says how many comments there are each time it reads them: the number on the clip follows, on
  // the feed being watched and in what each feed keeps for when it is come back to)
  const [counted, setCounted] = useState<Readonly<Record<string, number>>>({});
  const commentsCounted = useCallback((id: string, total: number) => {
    setCounted((now) => (now[id] === total ? now : { ...now, [id]: total }));
    for (const [key, held] of kept.current) {
      if (held.page.clips.some((clip) => clip.id === id && clip.comments !== total)) kept.current.set(key, { ...held, page: { ...held.page, clips: held.page.clips.map((clip) => (clip.id === id ? { ...clip, comments: total } : clip)) } });
    }
  }, []);

  // ---- to the side: a finger, a trackpad, an arrow key, or a name along the top
  const track = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ id: number; x: number; y: number; side: boolean | null; dx: number; at: number } | null>(null);
  const moving = useRef(false);

  /** The screen and the names drawn `dx` pixels across (without drawing the page again); `glide`: smoothly. */
  const shift = useCallback((dx: number, glide: boolean) => {
    const width = track.current?.clientWidth || 1;
    for (const [element, by] of [[track.current, dx], [names.current, (dx / width) * NAME_WIDTH]] as const) {
      if (!element) continue;
      element.style.transition = glide ? "transform 220ms cubic-bezier(0.2, 0.7, 0.2, 1)" : "none";
      element.style.transform = by ? `translateX(${by}px)` : "";
    }
  }, []);

  /** To the feed `steps` along (round and round): the screen glides across, then the feed beside is the one watched. */
  const go = useCallback(
    (steps: number) => {
      if (moving.current || steps === 0) return;
      moving.current = true;
      setOpened(null);
      const width = track.current?.clientWidth || 0;
      shift(steps > 0 ? -width : width, true);
      window.setTimeout(() => {
        const next = sectionAfter(sections, atNow.current, steps);
        atNow.current = next;
        setEntry(kept.current.get(sections[next].id) ?? null);
        setAt(next);
        setPaused(!autoplayOn());
        shift(0, false);
        moving.current = false;
      }, 230);
    },
    [sections, shift],
  );

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" || moving.current) return;
    swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY, side: null, dx: 0, at: event.timeStamp };
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const now = swipe.current;
    if (!now || now.id !== event.pointerId) return;
    const dx = event.clientX - now.x;
    const dy = event.clientY - now.y;
    if (now.side === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      now.side = Math.abs(dx) > Math.abs(dy) * 1.2;   // (mostly sideways: to another feed; mostly up or down: the clips)
      if (!now.side) {
        swipe.current = null;
        return;
      }
    }
    now.dx = dx;
    shift(dx, false);
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const now = swipe.current;
    swipe.current = null;
    if (!now?.side) return;
    const width = track.current?.clientWidth || 1;
    const quick = Math.abs(now.dx) / Math.max(1, event.timeStamp - now.at) > 0.5 && Math.abs(now.dx) > 40;
    if (Math.abs(now.dx) > width * SIDE_ENOUGH || quick) go(now.dx < 0 ? 1 : -1);
    else shift(0, true);
  }

  // a trackpad's swipe to the side, once a gesture
  const wheeled = useRef(0);
  function onWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (Math.abs(event.deltaX) < 30 || Math.abs(event.deltaX) < Math.abs(event.deltaY) * 1.5) return;
    if (event.timeStamp - wheeled.current < 700) return;
    wheeled.current = event.timeStamp;
    go(event.deltaX > 0 ? 1 : -1);
  }

  // the left and right arrows (the up and down ones are the feed's own)
  useEffect(
    () =>
      watchFeedKeys({
        space: () => false,
        arrow: () => false,
        side: (right) => {
          go(right ? 1 : -1);
          return true;
        },
      }),
    [go],
  );

  function onPointerCancel() {
    if (swipe.current?.side) shift(0, true);
    swipe.current = null;
  }

  const near = [-2, -1, 0, 1, 2].map((steps) => ({ steps, section: sections[sectionAfter(sections, at, steps)] }));
  // (on a wide screen, the comments stand beside the clip: the clip's column moves over for them)
  const beside = wide && opened?.what === "comments";
  return (
    <div data-black-screen className="fixed inset-x-0 top-0 bottom-0 z-[45] bg-black text-white app:bottom-[calc(4rem+env(safe-area-inset-bottom))]">
      {clear ? (
        <button type="button" onClick={() => setClear(false)} className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40 flex items-center gap-2 rounded-full bg-black/60 px-3 py-2 text-sm font-semibold" data-leave-clear>
          <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          {t("Leave clear mode")}
        </button>
      ) : null}
      {/* the screen's own bar: Home, the feeds' names, search (the app's own bar is put away: globals.css) */}
      <div data-own-bar data-clip-chrome className="absolute inset-x-0 top-0 z-30 flex items-center gap-1 bg-black/50 px-2 pb-2 pt-[max(0.375rem,env(safe-area-inset-top))]">
        <Link href="/" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10" aria-label={t("Home")} title={t("Home")}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" {...stroke}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
        </Link>
        <nav aria-label="Feeds" className="relative min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_25%,black_75%,transparent)]">
          <div ref={names} className="flex justify-center">
            {near.map(({ steps, section: one }) => (
              <button
                key={`${steps}-${one.id}`}
                type="button"
                onClick={() => go(steps)}
                aria-current={steps === 0 ? "page" : undefined}
                tabIndex={Math.abs(steps) === 1 ? 0 : -1}
                className={`shrink-0 truncate py-2 text-center text-sm ${steps === 0 ? "font-bold text-white" : "font-semibold text-white/55"}`}
                style={{ width: NAME_WIDTH, ...shadow }}
              >
                {one.label}
                {steps === 0 ? <span className="mx-auto mt-1 block h-0.5 w-6 rounded-full bg-white" aria-hidden="true" /> : null}
              </button>
            ))}
          </div>
        </nav>
        <Link href="/search" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10" aria-label={t("Search")} title={t("Search")}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" {...stroke}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
        </Link>
      </div>

      <div className={`relative h-full overflow-hidden ${beside ? "lg:flex lg:justify-center lg:gap-4" : ""}`} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onWheel={onWheel}>
        <div ref={track} className={`relative h-full ${beside ? "lg:w-[28rem] lg:shrink-0" : ""}`}>
          <div className="absolute inset-y-0 right-full w-full" aria-hidden="true"><Beside section={near[1].section} /></div>
          <SectionFeed
            key={section.id}
            section={section}
            initial={entry}
            signedIn={signedIn}
            place={place}
            muted={muted}
            speed={speed}
            paused={paused}
            setPaused={setPaused}
            onSound={() => setMuted((now) => !now)}
            onSpeed={() => setSpeed(nextSpeed)}
            opened={opened}
            setOpened={setOpened}
            onKept={onKept}
            wide={wide}
            counted={counted}
          />
          <div className="absolute inset-y-0 left-full w-full" aria-hidden="true"><Beside section={near[3].section} /></div>
        </div>
        {beside && shown ? <ClipCommentsBeside postId={shown.id} signedIn={signedIn} onClose={close} onCount={commentsCounted} height="100%" /> : null}
      </div>
      {!wide && opened?.what === "comments" ? <CommentsSheet key={opened.id} postId={opened.id} signedIn={signedIn} onClose={close} onCount={commentsCounted} /> : null}
      {opened?.what === "report" ? <ClipReport key={opened.id} postId={opened.id} onClose={close} /> : null}
    </div>
  );
}
