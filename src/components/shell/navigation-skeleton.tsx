"use client";

// Placeholders while the next screen is on its way (the owner, 15 October 2026: "loading placeholders"). A link tapped,
// and if the screen has not come within a moment, grey shapes of what is coming (cards, rows, a profile, a post, the
// clips' black, the map) stand in for the screen being left, so that a tap is always answered at once. Gone as soon as
// the screen arrives. Only between this site's own pages and for a plain tap (not one that opens a new tab, nor one on
// the tab of the screen one is on, which goes to its top: components/shell/app-shell.tsx stops that tap here).
//
// Done here, in the browser, rather than with Next's loading files: those would send every page before it is ready,
// so that a page that is not there, or one that needs a sign-in, could no longer say so in its answer (404, a redirect).
// A device that asks for less motion gets the shapes still.
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** A screen that comes sooner than this shows no placeholder at all; one that never comes is given up on. */
const AFTER_MS = 120;
const GIVE_UP_MS = 10000;

type Shape = "cards" | "rows" | "chat" | "profile" | "post" | "text" | "dark" | "map";

function shapeFor(path: string): Shape {
  if (path === "/clips" || path.startsWith("/clips/") || path === "/capture") return "dark";
  if (path === "/discover") return "map";
  if (/^\/u\/[^/]+$/.test(path)) return "profile";
  if (/^\/post\/[^/]+$/.test(path)) return "post";
  if (/^\/messages\/(?!new)[^/]+$/.test(path)) return "chat";
  if (path === "/" || path === "/saved" || path.startsWith("/discover/")) return "cards";
  if (path.startsWith("/news") || path.startsWith("/messages") || path === "/notifications" || path === "/search" || /^\/u\/[^/]+\/follow/.test(path)) return "rows";
  return "text";
}

const BLOCK = "rounded bg-ink/10 motion-safe:animate-pulse";

function Card() {
  return (
    <div className="card p-4">
      <div className={`${BLOCK} h-3 w-28`} />
      <div className={`${BLOCK} mt-3 h-5 w-4/5`} />
      <div className={`${BLOCK} mt-2 h-4 w-full`} />
      <div className={`${BLOCK} mt-3 aspect-video w-full rounded-lg`} />
      <div className={`${BLOCK} mt-3 h-3 w-40`} />
    </div>
  );
}

function Row() {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className={`${BLOCK} h-10 w-10 shrink-0 rounded-full`} />
      <div className="min-w-0 flex-1">
        <div className={`${BLOCK} h-4 w-3/5`} />
        <div className={`${BLOCK} mt-2 h-3 w-4/5`} />
      </div>
    </div>
  );
}

function Lines({ count = 4 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, at) => (
        <div key={at} className={`${BLOCK} mt-2 h-4 ${at === count - 1 ? "w-2/3" : "w-full"}`} />
      ))}
    </>
  );
}

function Placeholder({ shape }: { shape: Shape }) {
  switch (shape) {
    case "cards":
      return (
        <div className="space-y-3">
          <Card />
          <Card />
        </div>
      );
    case "rows":
      return (
        <div>
          <div className={`${BLOCK} h-8 w-48`} />
          <div className="mt-4 divide-y divide-rule">
            {Array.from({ length: 6 }, (_, at) => (
              <Row key={at} />
            ))}
          </div>
        </div>
      );
    case "chat":
      return (
        <div className="space-y-3">
          {["w-2/3", "ml-auto w-1/2", "w-3/5", "ml-auto w-2/5", "w-1/2"].map((place, at) => (
            <div key={at} className={`${BLOCK} h-10 rounded-2xl ${place}`} />
          ))}
        </div>
      );
    case "profile":
      return (
        <div>
          <div className="flex items-center gap-4">
            <div className={`${BLOCK} h-[72px] w-[72px] shrink-0 rounded-full`} />
            <div className="min-w-0 flex-1">
              <div className={`${BLOCK} h-7 w-1/2`} />
              <div className={`${BLOCK} mt-2 h-4 w-2/3`} />
            </div>
          </div>
          <div className="mt-6 space-y-3">
            <Card />
          </div>
        </div>
      );
    case "post":
      return (
        <div className="max-w-3xl">
          <div className={`${BLOCK} h-3 w-32`} />
          <div className={`${BLOCK} mt-3 h-8 w-11/12`} />
          <div className={`${BLOCK} mt-4 aspect-video w-full rounded-lg`} />
          <Lines />
        </div>
      );
    case "text":
      return (
        <div className="max-w-2xl">
          <div className={`${BLOCK} h-8 w-56`} />
          <div className="mt-4">
            <Lines count={6} />
          </div>
        </div>
      );
    default:
      return null;
  }
}

export function NavigationSkeleton() {
  const path = usePathname();
  const search = useSearchParams();
  const [shape, setShape] = useState<Shape | null>(null);
  const timers = useRef<{ wait?: ReturnType<typeof setTimeout>; giveUp?: ReturnType<typeof setTimeout> }>({});

  // the screen arrived: the placeholders go
  useEffect(() => {
    clearTimeout(timers.current.wait);
    clearTimeout(timers.current.giveUp);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the screen changing is what ends the wait (outside React's own state)
    setShape(null);
  }, [path, search]);

  // a link tapped (heard last, once the page's own handlers have had it: one that stops it here is not a new screen)
  useEffect(() => {
    const now = timers.current;
    const stop = () => {
      clearTimeout(now.wait);
      clearTimeout(now.giveUp);
      setShape(null);
    };
    const tapped = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== window.location.origin || /^\/(api|media)\//.test(to.pathname)) return;
      if (to.pathname === window.location.pathname && to.search === window.location.search) return;   // (the same screen: a place on it)
      clearTimeout(now.wait);
      clearTimeout(now.giveUp);
      const next = shapeFor(to.pathname);
      now.wait = setTimeout(() => setShape(next), AFTER_MS);
      now.giveUp = setTimeout(() => setShape(null), GIVE_UP_MS);
    };
    window.addEventListener("click", tapped);
    window.addEventListener("popstate", stop);
    return () => {
      stop();
      window.removeEventListener("click", tapped);
      window.removeEventListener("popstate", stop);
    };
  }, []);

  // in the page's own place, the screen being left put away meanwhile (globals.css, main[data-loading])
  const inPage = shape !== null && shape !== "dark" && shape !== "map";
  useEffect(() => {
    const main = document.getElementById("main");
    if (!main) return;
    if (inPage) main.dataset.loading = "1";
    else delete main.dataset.loading;
    return () => {
      delete main.dataset.loading;
    };
  }, [inPage]);

  if (!shape) return null;
  if (shape === "dark") {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-black" aria-hidden="true">
        <span className="h-10 w-10 rounded-full border-4 border-white/25 border-t-white motion-safe:animate-spin" />
      </div>
    );
  }
  if (shape === "map") return <div className="fixed inset-0 z-30 bg-ink/10 motion-safe:animate-pulse" aria-hidden="true" />;
  const main = document.getElementById("main");
  if (!main) return null;
  return createPortal(
    <div data-skeleton role="status" aria-label="Loading">
      <Placeholder shape={shape} />
    </div>,
    main,
  );
}
