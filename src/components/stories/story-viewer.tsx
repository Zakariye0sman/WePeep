"use client";

// One person's stories, one after another (the owner, 22 October 2026: "you can tap on it and see it and message and
// like it or share it and at the top of it there's a back button icon and a white progress bar showing it and there's
// multiple of those bars if there's multiple stories ... duets on stories"). Over the whole screen. Along the top, a
// white bar for each story (the one being shown fills as it plays), then the back arrow, who and when. A tap on the
// right goes on, on the left goes back; a finger held pauses it. A picture, or words alone, stay STORY_SECONDS; a video
// plays to its end. After the last, the next person's (in the Inbox's order), or back to the Inbox.
//
// Along the foot: a message to its author (a private message, saying which story it answers), the heart (as in the
// clips: white, then red), share, and "Duet" (the camera, with this story beside it). For one's own: how many saw each
// one and liked it (numbers, never who), and taking it down. A duet plays beside the story it answers.
//
// Since batch 7: a story for close friends says so; a poll is answered with a tap (then how it stands is shown, never
// who chose what), a question in a line that goes to its author as a message; and its author keeps a story in a
// highlight on their profile (or takes it out) from here. A highlight's stories are watched here too (`path`).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

import { Avatar } from "@/components/people/avatar";
import { LikeHeart, noteLike } from "@/components/clips/heart-burst";
import { ShareButton } from "@/components/posts/share-button";
import { StoryFace } from "@/components/stories/story-face";
import { toast } from "@/components/shell/toasts";
import { timeAgo } from "@/lib/site/format";
import type { ShownStory } from "@/lib/stories";
import { STORY_SECONDS } from "@/lib/stories/rules";
import { ANSWER_MAX } from "@/lib/stories/stickers";

/** A finger held this long pauses the story; let go sooner, it is a tap. */
const HOLD_MS = 220;
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

type Person = { username: string; displayName: string | null; avatarId: string | null };

export function StoryViewer({ author, stories: first, mine, next, before, highlights = [], path, heading }: { author: Person; stories: ShownStory[]; mine: boolean; next: string | null; before: string | null; highlights?: { id: string; title: string }[]; path?: string; heading?: string }) {
  const router = useRouter();
  const [stories, setStories] = useState(first);
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const [typing, setTyping] = useState(false);
  const [asking, setAsking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [fresh, setFresh] = useState(0);
  const [reply, setReply] = useState("");
  const [answer, setAnswer] = useState("");
  const [highlighting, setHighlighting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [title, setTitle] = useState("");
  const bar = useRef<HTMLSpanElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const spent = useRef(0);
  const press = useRef<{ x: number; timer: ReturnType<typeof setTimeout> | null; held: boolean } | null>(null);
  const story = stories[Math.min(at, stories.length - 1)];
  const paused = held || typing || asking || highlighting;
  const name = author.displayName || `@${author.username}`;

  const leave = useCallback(() => router.push("/inbox"), [router]);
  /** The back arrow (and Escape): back where the stories were opened from (the Inbox, a profile), or the Inbox. */
  const close = useCallback(() => (window.history.length > 1 ? router.back() : router.push("/inbox")), [router]);
  const forward = useCallback(() => {
    spent.current = 0;
    if (at < stories.length - 1) setAt(at + 1);
    else if (next) router.replace(`/stories/${next}`);
    else leave();
  }, [at, stories.length, next, router, leave]);
  const back = useCallback(() => {
    spent.current = 0;
    if (at > 0) setAt(at - 1);
    else if (before) router.replace(`/stories/${before}`);
    else if (video.current) video.current.currentTime = 0;
  }, [at, before, router]);

  // seen: once, so that it is not new to this person again (its author sees a number)
  useEffect(() => {
    void fetch(`/api/stories/${encodeURIComponent(story.id)}/seen`, { method: "POST" }).catch(() => undefined);
  }, [story.id]);

  // a video plays (with its sound, where the phone allows it; without, where it does not), and rests while paused
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    if (paused) {
      player.pause();
      return;
    }
    void player.play().catch(() => {
      // (a phone that will not play sound before a tap on the page itself: without sound, and a button for it)
      setMuted(true);
      player.muted = true;
      void player.play().catch(() => undefined);
    });
  }, [paused, story.id]);

  // the bar of the story being shown fills as it plays; a picture or words go on after STORY_SECONDS
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const gone = now - last;
      last = now;
      const player = video.current;
      if (!paused) {
        if (story.media?.kind === "VIDEO" && player) {
          if (player.duration > 0 && bar.current) bar.current.style.transform = `scaleX(${player.currentTime / player.duration})`;
        } else {
          spent.current += gone;
          const share = Math.min(1, spent.current / (STORY_SECONDS * 1000));
          if (bar.current) bar.current.style.transform = `scaleX(${share})`;
          if (share >= 1) {
            forward();
            return;
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [story.id, story.media?.kind, paused, forward]);

  // the keys: the arrows go back and on, Escape goes back where they were opened from
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typing || document.querySelector("dialog[open]")) return;
      if (event.key === "ArrowRight") forward();
      else if (event.key === "ArrowLeft") back();
      else if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [typing, forward, back, close]);

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const now = { x: event.clientX, timer: null as ReturnType<typeof setTimeout> | null, held: false };
    now.timer = setTimeout(() => {
      now.held = true;
      setHeld(true);
    }, HOLD_MS);
    press.current = now;
  }
  function up(event: PointerEvent<HTMLDivElement>) {
    const now = press.current;
    press.current = null;
    if (!now) return;
    if (now.timer) clearTimeout(now.timer);
    if (now.held) return setHeld(false);
    const box = event.currentTarget.getBoundingClientRect();
    if (now.x - box.left < box.width * 0.3) back();
    else forward();
  }

  async function like() {
    const was = story.liked;
    setStories((all) => all.map((one) => (one.id === story.id ? { ...one, liked: !was } : one)));
    if (!was) {
      noteLike();
      setFresh((now) => now + 1);
    }
    try {
      const answer = await fetch(`/api/stories/${encodeURIComponent(story.id)}/like`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ liked: !was }) });
      if (!answer.ok) throw new Error(String(answer.status));
    } catch {
      setStories((all) => all.map((one) => (one.id === story.id ? { ...one, liked: was } : one)));
    }
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const words = reply.trim();
    if (!words) return;
    try {
      const answer = await fetch(`/api/stories/${encodeURIComponent(story.id)}/reply`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: words }) });
      const said = (await answer.json().catch(() => null)) as { error?: string } | null;
      if (!answer.ok) throw new Error(said?.error ?? "That message could not be sent.");
      setReply("");
      (document.activeElement as HTMLElement | null)?.blur();
      toast({ text: `Sent to ${name}` });
    } catch (error) {
      toast({ text: error instanceof Error ? error.message : "That message could not be sent." });
    }
  }

  /** A poll's answer: how it then stands comes back (never who chose what). */
  async function vote(option: number) {
    try {
      const answered = await fetch(`/api/stories/${encodeURIComponent(story.id)}/vote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ option }) });
      const said = (await answered.json().catch(() => null)) as { shares?: number[]; error?: string } | null;
      if (!answered.ok || !said?.shares) throw new Error(said?.error ?? "That answer could not be sent.");
      setStories((all) => all.map((one) => (one.id === story.id && one.poll ? { ...one, poll: { ...one.poll, chosen: option, shares: said.shares ?? null } } : one)));
    } catch (error) {
      toast({ text: error instanceof Error ? error.message : "That answer could not be sent." });
    }
  }

  /** An answer to its question: a private message to its author. */
  async function sendAnswer(event: React.FormEvent) {
    event.preventDefault();
    const words = answer.trim();
    if (!words) return;
    try {
      const answered = await fetch(`/api/stories/${encodeURIComponent(story.id)}/answer`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer: words }) });
      const said = (await answered.json().catch(() => null)) as { error?: string } | null;
      if (!answered.ok) throw new Error(said?.error ?? "That answer could not be sent.");
      setAnswer("");
      (document.activeElement as HTMLElement | null)?.blur();
      toast({ text: `Sent to ${name}` });
    } catch (error) {
      toast({ text: error instanceof Error ? error.message : "That answer could not be sent." });
    }
  }

  /** One's own story into a highlight (one already made, or a new one), or out of it. */
  async function keepIn(into: { highlightId?: string; title?: string } | null) {
    const done = await fetch(`/api/stories/${encodeURIComponent(story.id)}/highlight`, into ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(into) } : { method: "DELETE" }).catch(() => null);
    const said = (await done?.json().catch(() => null)) as { highlightId?: string; error?: string } | null;
    if (!done?.ok) return toast({ text: said?.error ?? "That could not be done just now. Please try again." });
    const kept = into ? { id: said?.highlightId ?? "", title: into.title ?? highlights.find((one) => one.id === into.highlightId)?.title ?? "" } : null;
    setStories((all) => all.map((one) => (one.id === story.id ? { ...one, highlight: kept } : one)));
    setHighlighting(false);
    setTitle("");
    toast({ text: kept ? `Kept in "${kept.title}" on your profile` : "Taken out of the highlight" });
  }

  /** The whole highlight off their profile. Its page is then gone, and with it any story already past its day. */
  async function endHighlight() {
    const id = story.highlight?.id;
    if (!id) return;
    const done = await fetch(`/api/highlights/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    if (!done?.ok) return toast({ text: "That could not be done just now. Please try again." });
    setHighlighting(false);
    setEnding(false);
    toast({ text: "Highlight taken away" });
    if (heading) return router.replace(`/u/${author.username}`);
    setStories((all) => all.map((one) => (one.highlight?.id === id ? { ...one, highlight: null } : one)));
  }

  async function takeDown() {
    setAsking(false);
    const answer = await fetch(`/api/stories/${encodeURIComponent(story.id)}`, { method: "DELETE" }).catch(() => null);
    if (!answer?.ok) return toast({ text: "That story could not be taken down just now. Please try again." });
    toast({ text: "Story taken down" });
    if (stories.length === 1) return leave();
    spent.current = 0;
    setStories((all) => all.filter((one) => one.id !== story.id));
    setAt((now) => Math.min(now, stories.length - 2));
  }

  const face = <StoryFace ref={video} media={story.media} text={story.text} background={story.background} muted={muted} onEnded={forward} />;
  return (
    <div className="fixed inset-0 z-[70] select-none bg-black text-white" data-story-viewer={author.username}>
      {/* the story itself: a tap at the left goes back, anywhere else goes on; held, it pauses */}
      <div className="absolute inset-0" onPointerDown={down} onPointerUp={up} onPointerCancel={() => { if (press.current?.timer) clearTimeout(press.current.timer); press.current = null; setHeld(false); }} onContextMenu={(event) => event.preventDefault()}>
        {story.duetOf ? (
          <div className="flex h-full">
            <div className="h-full w-1/2"><StoryFace media={story.duetOf.media} text={story.duetOf.text} background={story.duetOf.background} muted loop /></div>
            <div className="h-full w-1/2">{face}</div>
          </div>
        ) : (
          face
        )}
      </div>

      {/* along the top: a bar for each story, then the way back, who and when */}
      <div className={`pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/65 to-transparent px-3 pb-8 pt-[max(0.5rem,env(safe-area-inset-top))] transition-opacity ${held ? "opacity-0" : ""}`}>
        <div className="flex gap-1" aria-hidden="true">
          {stories.map((one, index) => (
            <span key={one.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
              <span ref={index === at ? bar : undefined} className="block h-full origin-left rounded-full bg-white" style={{ transform: `scaleX(${index < at ? 1 : 0})` }} />
            </span>
          ))}
        </div>
        <p className="sr-only" aria-live="polite">Story {at + 1} of {stories.length}</p>
        <div className="pointer-events-auto mt-2 flex items-center gap-2">
          <button type="button" onClick={close} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10" aria-label="Back" title="Back">
            <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" {...stroke}><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <Link href={`/u/${author.username}`} className="flex min-w-0 items-center gap-2">
            <Avatar person={author} size={32} />
            <span className="truncate font-semibold">{heading ?? (mine ? "Your story" : name)}</span>
          </Link>
          {story.closeFriends ? <span className="shrink-0 rounded-full bg-[#08753a] px-2 py-0.5 text-xs font-semibold">Close friends</span> : null}
          <span className="shrink-0 text-sm text-white/75" suppressHydrationWarning>{timeAgo(new Date(story.createdAt))}</span>
          {muted && story.media?.kind === "VIDEO" ? (
            <button type="button" className="ml-auto flex h-10 w-10 items-center justify-center rounded-full bg-black/40" onClick={() => { setMuted(false); if (video.current) video.current.muted = false; }} aria-label="Turn the sound on" title="Sound on">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" {...stroke}><path d="M4 10v4h4l5 4V6L8 10zM17 9l5 6M22 9l-5 6" /></svg>
            </button>
          ) : null}
          {/* (one's own, not for close friends: kept in a highlight on one's profile, after its day) */}
          {mine && !story.closeFriends ? (
            <button type="button" className={`${muted && story.media?.kind === "VIDEO" ? "" : "ml-auto"} flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10 ${story.highlight ? "text-yellow-300" : ""}`} onClick={() => setHighlighting(true)} aria-label={story.highlight ? `In your highlight: ${story.highlight.title}` : "Keep it in a highlight"} title="Highlight">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" {...stroke} fill={story.highlight ? "currentColor" : "none"}><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6-4.5-4.1 6-.7z" /></svg>
            </button>
          ) : null}
          {mine ? (
            <button type="button" className={`${muted && story.media?.kind === "VIDEO" ? "" : mine && !story.closeFriends ? "" : "ml-auto"} flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10`} onClick={() => setAsking(true)} aria-label="Take this story down" title="Take it down">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" {...stroke}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
            </button>
          ) : null}
        </div>
        {story.duetOf ? <p className="mt-1 pl-12 text-xs font-semibold text-white/85">A duet with {story.duetOf.by}&apos;s story</p> : story.duetGone ? <p className="mt-1 pl-12 text-xs text-white/75">Answered a story that is no longer up</p> : null}
      </div>

      {/* a poll: a tap chooses; then how it stands (its author sees it all along, never who chose what) */}
      {story.poll ? (
        <div className={`absolute inset-x-6 bottom-28 rounded-2xl bg-white/95 p-4 text-ink shadow-lg transition-opacity ${held ? "opacity-0" : ""}`} data-story-poll>
          <p className="text-center font-semibold">{story.poll.question}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {story.poll.options.map((option, index) => (
              <button key={option} type="button" disabled={mine || story.poll!.chosen !== null} onClick={() => void vote(index)} aria-pressed={story.poll!.chosen === index} className="relative overflow-hidden rounded-xl border border-rule px-3 py-2 font-semibold disabled:cursor-default">
                {story.poll!.shares ? <span className="absolute inset-y-0 left-0 bg-[#08753a]/20" style={{ width: `${story.poll!.shares[index]}%` }} aria-hidden="true" /> : null}
                <span className="relative">{option}{story.poll!.shares ? ` · ${story.poll!.shares[index]}%` : ""}</span>
              </button>
            ))}
          </div>
          {mine && story.poll.votes !== null ? <p className="mt-2 text-center text-sm text-ink-soft">{story.poll.votes === 1 ? "1 answer" : `${story.poll.votes} answers`}</p> : null}
        </div>
      ) : null}
      {/* a question: answered in a line, as a private message to its author */}
      {story.question ? (
        <form onSubmit={(event) => void sendAnswer(event)} className={`absolute inset-x-6 bottom-28 rounded-2xl bg-white/95 p-4 text-ink shadow-lg transition-opacity ${held ? "opacity-0" : ""}`} data-story-question>
          <p className="text-center font-semibold">{story.question}</p>
          {mine ? (
            <p className="mt-2 text-center text-sm text-ink-soft">Answers come to you as messages.</p>
          ) : (
            <div className="mt-3 flex gap-2">
              <label htmlFor="story-answer" className="sr-only">Your answer</label>
              <input id="story-answer" value={answer} onChange={(event) => setAnswer(event.target.value)} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} maxLength={ANSWER_MAX} placeholder="Your answer" className="field min-w-0 flex-1" />
              <button type="submit" className="button button-primary" disabled={!answer.trim()}>Send</button>
            </div>
          )}
        </form>
      ) : null}

      {/* along the foot: a message, the heart, share, a duet; for one's own, how it was seen */}
      <div className={`absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/65 to-transparent px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-8 transition-opacity ${held ? "pointer-events-none opacity-0" : ""}`}>
        {mine ? (
          <p className="flex flex-1 items-center gap-4 text-sm font-semibold">
            <span className="flex items-center gap-1.5"><svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" {...stroke}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>{story.views === 1 ? "1 person saw it" : `${story.views ?? 0} people saw it`}</span>
            {story.likes ? <span className="flex items-center gap-1.5"><svg viewBox="0 0 24 24" className="h-5 w-5 text-[#ff2d55]" aria-hidden="true" fill="currentColor"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>{story.likes}</span> : null}
          </p>
        ) : (
          <>
            <form onSubmit={(event) => void send(event)} className="min-w-0 flex-1">
              <label htmlFor="story-reply" className="sr-only">Message {name}</label>
              <input id="story-reply" value={reply} onChange={(event) => setReply(event.target.value)} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} maxLength={2000} placeholder={`Message ${name}`} enterKeyHint="send" className="w-full rounded-full border border-white/60 bg-black/20 px-4 py-2.5 text-white placeholder:text-white/70 focus:outline-none focus:ring-2 focus:ring-white/70" />
            </form>
            <button type="button" onClick={() => void like()} aria-pressed={story.liked} aria-label={story.liked ? "Take back your like" : "Like"} className="flex h-11 w-11 shrink-0 items-center justify-center">
              <LikeHeart liked={story.liked} fresh={fresh} />
            </button>
          </>
        )}
        <ShareButton look="clip" path={path ?? `/stories/${author.username}`} title={heading ?? (mine ? "My story" : `${name}'s story`)} />
        {mine ? (
          <Link href="/capture?story=1" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" aria-label="Add to your story" title="Add to your story">
            <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true" {...stroke}><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></svg>
          </Link>
        ) : (
          <Link href={`/capture?duet=${encodeURIComponent(story.id)}`} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" aria-label="Duet: record beside this story" title="Duet">
            <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true" {...stroke}><rect x="2.5" y="5" width="8.5" height="14" rx="2" /><rect x="13" y="5" width="8.5" height="14" rx="2" /><path d="M17.25 9.5v5M14.75 12h5" /></svg>
          </Link>
        )}
      </div>

      {/* keeping one's own story in a highlight, or taking it out */}
      {highlighting ? (
        <div className="absolute inset-0 z-30 flex items-end justify-center bg-black/50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center" role="dialog" aria-modal="true" aria-label="Keep it in a highlight">
          <div className="w-full max-w-sm rounded-2xl bg-raised p-4 text-ink">
            {story.highlight && ending ? (
              <>
                <p className="font-semibold">Take away &ldquo;{story.highlight.title}&rdquo;?</p>
                <p className="mt-1 text-sm text-ink-soft">Stories in it that are past their day go for good.</p>
                <div className="mt-4 flex gap-2">
                  <button type="button" className="button flex-1" onClick={() => setEnding(false)}>Keep it</button>
                  <button type="button" className="button button-primary flex-1" onClick={() => void endHighlight()}>Take it away</button>
                </div>
              </>
            ) : story.highlight ? (
              <>
                <p className="font-semibold">In your highlight &ldquo;{story.highlight.title}&rdquo;</p>
                <p className="mt-1 text-sm text-ink-soft">It stays on your profile after its day, until you take it out.</p>
                <div className="mt-4 flex gap-2">
                  <button type="button" className="button flex-1" onClick={() => setHighlighting(false)}>Keep it there</button>
                  <button type="button" className="button button-primary flex-1" onClick={() => void keepIn(null)}>Take it out</button>
                </div>
                <button type="button" className="button button-quiet mt-2 w-full" onClick={() => setEnding(true)}>Take the whole highlight away</button>
              </>
            ) : (
              <>
                <p className="font-semibold">Keep it in a highlight on your profile</p>
                <p className="mt-1 text-sm text-ink-soft">Anyone who can see your profile can see it, after its day too.</p>
                {highlights.length ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {highlights.map((one) => <button key={one.id} type="button" className="button button-small" onClick={() => void keepIn({ highlightId: one.id })}>{one.title}</button>)}
                  </div>
                ) : null}
                <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (title.trim()) void keepIn({ title }); }}>
                  <label htmlFor="highlight-title" className="sr-only">A new highlight&apos;s title</label>
                  <input id="highlight-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={30} placeholder="A new highlight: its title" className="field min-w-0 flex-1" />
                  <button type="submit" className="button button-primary" disabled={!title.trim()}>Add</button>
                </form>
                <button type="button" className="button button-quiet mt-3 w-full" onClick={() => setHighlighting(false)}>Not now</button>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* taking one's own story down: asked first */}
      {asking ? (
        <div className="absolute inset-0 z-30 flex items-end justify-center bg-black/50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center" role="dialog" aria-modal="true" aria-label="Take this story down?">
          <div className="w-full max-w-sm rounded-2xl bg-raised p-4 text-ink">
            <p className="font-semibold">Take this story down?</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="button flex-1" onClick={() => setAsking(false)}>Keep it</button>
              <button type="button" className="button button-primary flex-1" onClick={() => void takeDown()}>Take it down</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
