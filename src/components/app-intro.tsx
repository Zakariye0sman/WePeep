"use client";

// The introduction: what someone sees the first time they open the installed app. Five short screens, each with a
// small moving picture: the logo coming up like the shoot it is, a pin landing on a place, a claim's badges arriving
// one by one, evidence carrying a post upward, and a way in. It can be swiped, tapped through or skipped, and is not
// shown again on that device (lib/app.ts: INTRO_KEY). "See the introduction again" on the You screen replays it.
//
// It is in every page, put away by CSS until <html> carries data-intro, which the script that runs before the page is
// drawn sets on the app's first opening: so it covers the screen from the first moment. The movement is CSS
// (globals.css), and is switched off for anyone whose device asks for less motion.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { StatusBadge } from "@/components/badge";
import { Logo } from "@/components/logo";
import { INTRO_KEY } from "@/lib/app";

const later = (seconds: number) => ({ animationDelay: `${seconds}s` });

function Sprout() {
  return (
    <div className="flex flex-col items-center">
      <div className="intro-sway">
        <Logo large className="intro-sprout h-44 w-44" />
      </div>
      <span className="intro-ground mt-1 h-1.5 w-28 rounded-full bg-rule-strong" />
    </div>
  );
}

function Pin() {
  return (
    <svg viewBox="0 0 200 180" className="h-44 w-auto" aria-hidden="true" fill="none">
      <ellipse cx="100" cy="150" rx="22" ry="7" className="intro-ripple" stroke="var(--brand)" strokeWidth="3" />
      <ellipse cx="100" cy="150" rx="22" ry="7" className="intro-ripple" style={later(1.9)} stroke="var(--brand)" strokeWidth="3" />
      <ellipse cx="100" cy="150" rx="13" ry="4" fill="var(--rule-strong)" opacity="0.5" />
      <g className="intro-drop">
        <path d="M100 148s-38-34-38-68a38 38 0 1 1 76 0c0 34-38 68-38 68z" fill="var(--brand)" stroke="var(--ink)" strokeWidth="5" strokeLinejoin="round" />
        <circle cx="100" cy="80" r="14" fill="var(--paper)" stroke="var(--ink)" strokeWidth="5" />
      </g>
    </svg>
  );
}

function Badges() {
  return (
    <div className="flex w-64 flex-col gap-3" aria-hidden="true">
      {/* a sentence someone marked as a claim, and the badge its evidence earns as more is attached */}
      <div className="intro-rise card space-y-2 p-4">
        <span className="block h-2 w-11/12 rounded-full bg-rule-strong" />
        <span className="block h-2 w-full rounded-full bg-brand/70" />
        <span className="block h-2 w-7/12 rounded-full bg-rule-strong" />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="intro-pop" style={later(0.35)}><StatusBadge status="UNSUPPORTED" /></span>
        <span className="intro-pop" style={later(0.85)}><StatusBadge status="SUPPORTED" /></span>
        <span className="intro-pop" style={later(1.35)}><StatusBadge status="CORROBORATED" /></span>
      </div>
    </div>
  );
}

function Rising() {
  // three posts: the better evidenced, the taller; the tallest is the one that is seen first
  const bars = [
    { height: "h-14", colour: "bg-rule-strong", delay: 0.15 },
    { height: "h-36", colour: "bg-brand", delay: 0.45 },
    { height: "h-24", colour: "bg-brand/60", delay: 0.3 },
  ];
  return (
    <div className="flex h-44 items-end gap-4" aria-hidden="true">
      {bars.map((bar) => (
        <span key={bar.height} className={`intro-grow w-12 rounded-t-lg border-2 border-ink ${bar.height} ${bar.colour}`} style={later(bar.delay)} />
      ))}
    </div>
  );
}

const SCREENS = [
  { title: "Welcome to Prosophic", words: "Citizen journalism and debate where reach is earned by evidence.", picture: <Sprout /> },
  { title: "Report what happens where you live", words: "Post what you saw: a report, footage or a local issue. A pseudonym is fine, and location and device details are taken out of your files.", picture: <Pin /> },
  { title: "Every claim shows its evidence", words: "Mark the sentences that are claims of fact and attach evidence. Each claim carries a badge that follows what is attached to it.", picture: <Badges /> },
  { title: "Reach is earned by evidence", words: "Likes never decide what you see. Better-evidenced posts rise, and the AI shows its sources and its reasoning.", picture: <Rising /> },
  { title: "You're ready", words: "Create an account to report, reply and follow. Or look around first: reading needs no account.", picture: <Sprout /> },
];

function Screens({ onDone }: { onDone: () => void }) {
  // which screen, and which way it was reached (the next one comes in from the right, the one before from the left)
  const [{ at, direction }, setPlace] = useState<{ at: number; direction: "forward" | "back" }>({ at: 0, direction: "forward" });
  const swipeFrom = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const last = at === SCREENS.length - 1;
  const screen = SCREENS[at];

  const go = useCallback((step: (now: number) => number) => {
    setPlace((now) => {
      const to = Math.min(SCREENS.length - 1, Math.max(0, step(now.at)));
      return to === now.at ? now : { at: to, direction: to > now.at ? "forward" : "back" };
    });
  }, []);

  useEffect(() => {
    box.current?.focus();
    const keys = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") go((now) => now + 1);
      else if (event.key === "ArrowLeft") go((now) => now - 1);
      else if (event.key === "Escape") onDone();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [go, onDone]);

  return (
    <div
      ref={box}
      tabIndex={-1}
      className="mx-auto flex h-full w-full max-w-md flex-col px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] outline-none"
      onTouchStart={(event) => {
        swipeFrom.current = event.touches[0].clientX;
      }}
      onTouchEnd={(event) => {
        if (swipeFrom.current === null) return;
        const moved = event.changedTouches[0].clientX - swipeFrom.current;
        swipeFrom.current = null;
        if (Math.abs(moved) > 48) go((now) => now + (moved < 0 ? 1 : -1));
      }}
    >
      <div className="flex min-h-11 items-center justify-between">
        {at > 0 ? <button type="button" className="link text-sm text-ink-soft" onClick={() => go((now) => now - 1)}>Back</button> : <span />}
        {last ? <span /> : <button type="button" className="link text-sm text-ink-soft" onClick={onDone}>Skip</button>}
      </div>

      {/* (keyed by the screen, so each one arrives afresh and its picture plays from the start) */}
      <div key={at} data-direction={direction} className="intro-slide flex flex-1 flex-col items-center justify-center text-center">
        <div className="flex h-52 items-center justify-center">{screen.picture}</div>
        <h2 className="intro-rise headline mt-8 text-3xl" style={later(0.15)}>{screen.title}</h2>
        <p className="intro-rise mt-3 text-lg text-ink-soft" style={later(0.3)}>{screen.words}</p>
      </div>

      <div className="flex justify-center gap-2 py-5" role="group" aria-label={`Screen ${at + 1} of ${SCREENS.length}`}>
        {SCREENS.map((item, index) => (
          <button
            key={item.title}
            type="button"
            aria-label={`Go to screen ${index + 1}`}
            aria-current={index === at ? "step" : undefined}
            onClick={() => go(() => index)}
            className={`intro-dot h-2 rounded-full ${index === at ? "w-7 bg-brand" : "w-2 bg-rule-strong"}`}
          />
        ))}
      </div>

      {last ? (
        <div className="space-y-3">
          <Link href="/signin" className="button button-primary min-h-12 w-full" onClick={onDone}>Create an account or sign in</Link>
          <button type="button" className="button min-h-12 w-full" onClick={onDone}>Look around first</button>
        </div>
      ) : (
        <button type="button" className="button button-primary min-h-12 w-full" onClick={() => go((now) => now + 1)}>Next</button>
      )}
    </div>
  );
}

// Whether the introduction is up: <html> carries data-intro (set before the page is drawn, or by "see it again").
function watchIntro(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-intro"] });
  return () => observer.disconnect();
}

/** In every page. Shows nothing until the introduction is called for. */
export function AppIntro() {
  const showing = useSyncExternalStore(watchIntro, () => document.documentElement.dataset.intro === "1", () => false);
  const [leaving, setLeaving] = useState(false);

  const done = useCallback(() => {
    try {
      localStorage.setItem(INTRO_KEY, "seen");
    } catch {
      /* private mode: it will be shown again next time, which is the lesser harm */
    }
    setLeaving(true);
    // (it fades, then goes; the page under it has been there all along)
    window.setTimeout(() => {
      delete document.documentElement.dataset.intro;
      setLeaving(false);
    }, 280);
  }, []);

  return (
    <div className={`app-intro fixed inset-0 z-[60] bg-paper ${leaving ? "is-leaving" : ""}`} role="dialog" aria-modal="true" aria-label="Welcome to Prosophic">
      {showing ? <Screens onDone={done} /> : null}
    </div>
  );
}

/** "See the introduction again": on the You screen. */
export function ReplayIntro({ className }: { className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        try {
          localStorage.removeItem(INTRO_KEY);
        } catch {
          /* nothing was remembered */
        }
        window.scrollTo(0, 0);
        document.documentElement.dataset.intro = "1";
      }}
    >
      See the introduction again
    </button>
  );
}
