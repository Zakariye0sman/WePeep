"use client";

// Keeps what a signed-in person sees up to date without their asking: the page holds a connection open to the
// server (app/api/live), which says when something has changed for them (a message, a message read, a request, a
// notification), and the page then asks the server for itself again. So a conversation fills in as it is written,
// and the numbers on the bell and on Messages are right.
//
// The connection is open only while the page is the one being looked at. Where asking for the page again could get
// in someone's way (the camera, something being written), it is not asked for: they see what is new when they move on.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { TYPING } from "@/components/messages/typing";

/** Screens that are left alone while they are open. */
const LEFT_ALONE = [/^\/capture/, /^\/new/, /^\/post\/[^/]+\/edit/, /^\/welcome/, /^\/signin/];
/**
 * The page also looks for itself now and then: everywhere when the connection cannot be had (a network that will not
 * carry it), and on the Messages screens whatever the connection says, because something between the server and the
 * phone can hold a connection open and still keep back what is sent down it. A conversation is then never more than
 * this far behind.
 */
const LOOK_EVERY_MS = 20_000;
const ALWAYS_LOOKED_AT = /^\/messages/;

export function LiveRefresh() {
  const router = useRouter();
  const path = usePathname();
  const here = useRef(path);
  useEffect(() => {
    here.current = path;
  }, [path]);

  useEffect(() => {
    let source: EventSource | null = null;
    let waiting: ReturnType<typeof setTimeout> | null = null;
    let looking: ReturnType<typeof setInterval> | null = null;
    const again = () => {
      // (several things at once ask once)
      if (waiting || document.visibilityState !== "visible" || LEFT_ALONE.some((screen) => screen.test(here.current))) return;
      waiting = setTimeout(() => {
        waiting = null;
        router.refresh();
      }, 120);
    };
    const close = () => {
      source?.close();
      source = null;
    };
    const open = () => {
      if (source || document.visibilityState !== "visible" || typeof EventSource === "undefined") return;
      const stream = new EventSource("/api/live");
      source = stream;
      stream.onmessage = (message) => {
        // (someone typing in a conversation: that conversation's page shows it, and nothing is asked for again)
        try {
          const event = JSON.parse(message.data) as { what?: string };
          if (event.what === "typing") return void window.dispatchEvent(new CustomEvent(TYPING, { detail: event }));
        } catch {
          /* not one of ours: treated as news */
        }
        again();
      };
      // (told there are too many pages open already: this one stops asking, and looks now and then instead)
      stream.addEventListener("full", close);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        open();
        again();   // (whatever happened while it was not being looked at)
      } else {
        close();
      }
    };
    open();
    document.addEventListener("visibilitychange", onVisible);
    looking = setInterval(() => {
      if (!source || source.readyState !== EventSource.OPEN || ALWAYS_LOOKED_AT.test(here.current)) again();
    }, LOOK_EVERY_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (waiting) clearTimeout(waiting);
      if (looking) clearInterval(looking);
      close();
    };
  }, [router]);
  return null;
}
