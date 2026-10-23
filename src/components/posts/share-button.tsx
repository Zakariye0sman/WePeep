"use client";

// Sharing something (the owner, 15 October 2026: "There's no Share button anywhere"): one small window from the Share
// button, wherever there is something to share (a post, a clip, a profile, a place, a news story), with its link to
// copy, the phone's own share sheet (any app on it: messages, WhatsApp, mail), and, in the app, sending it to someone
// here in a private message. The website is for looking around, so it offers the first two and not the third.
//
// The link is always this site's own page for the thing, so that it opens here, and its title and picture come with
// it into the other app (lib/site/share.ts).
import Link from "next/link";
import { useId, useRef, useState, useSyncExternalStore } from "react";

const never = () => () => {};
/** Whether this device has a share sheet a page may open (phones mostly; some computers). */
const canShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

/**
 * Copies the link to a page of this site. Whether it was copied. (`within`: an open window the page behind cannot be
 * chosen from, where the older way's box must go.)
 */
async function copyLink(path: string, within?: HTMLElement | null): Promise<boolean> {
  const link = new URL(path, window.location.origin).toString();
  try {
    await navigator.clipboard.writeText(link);
    return true;
  } catch {
    // No clipboard to write to here, or it was refused (some apps' own browsers): the older way, through a box
    // chosen out of sight
    const box = document.createElement("textarea");
    box.value = link;
    box.readOnly = true;
    box.style.position = "fixed";
    box.style.opacity = "0";
    (within ?? document.body).appendChild(box);
    box.select();
    const done = document.execCommand("copy");
    box.remove();
    return done;
  }
}

type Look = "button" | "icon" | "clip";

export function ShareButton({ path, title, text, message, look = "button", className = "", label = "Share" }: {
  /** The page on this site to share: "/post/abc", "/u/someone". */
  path: string;
  title: string;
  /** A line about it, for the share sheet. */
  text?: string;
  /** Where "Send in a message" goes (the new-message page with this thing on it), or nothing. */
  message?: string | null;
  look?: Look;
  className?: string;
  /** What the button says, where "Share" would not (the You screen's "Invite friends"). */
  label?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const native = useSyncExternalStore(never, canShare, () => false);
  const url = () => new URL(path, window.location.origin).toString();

  function open() {
    setCopied(null);
    dialog.current?.showModal();
  }
  function close() {
    dialog.current?.close();
  }
  async function copy() {
    // (failing every way, the link is shown, chosen, to be copied by hand)
    setCopied((await copyLink(path, dialog.current)) ? "yes" : "no");
  }
  async function shareElsewhere() {
    close();
    try {
      await navigator.share({ title, text, url: url() });
    } catch {
      /* the sheet was closed without sharing: nothing to say */
    }
  }

  const icon = (
    <svg viewBox="0 0 24 24" className={look === "clip" ? "h-7 w-7" : "h-5 w-5"} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 15V3M7.5 7.5L12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
  return (
    <>
      {look === "button" ? (
        <button type="button" className={`button button-small ${className}`} onClick={open}>
          {icon}
          {label}
        </button>
      ) : look === "clip" ? (
        // (in the clips, down the side: the icon alone, as the like and the comments beside it)
        <button type="button" className={`flex h-11 w-11 items-center justify-center rounded-full text-white [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.8))] ${className}`} onClick={open} aria-label="Share" title="Share">
          {icon}
        </button>
      ) : (
        <button type="button" className={`flex h-9 w-9 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink ${className}`} onClick={open} aria-label="Share" title="Share">
          {icon}
        </button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClick={(event) => event.target === dialog.current && close()}
        className="m-auto mb-0 w-full max-w-md rounded-t-2xl border border-rule bg-raised p-0 text-ink backdrop:bg-black/50 sm:mb-auto sm:rounded-2xl"
      >
        {/* (the padding is inside: a tap on the dialog itself is a tap beside it, which closes it) */}
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <h2 id={heading} className="truncate font-semibold">{title}</h2>
          <div className="mt-3 grid gap-2">
            <button type="button" className="button w-full" onClick={() => void copy()} aria-live="polite">
              {copied === "yes" ? "Link copied" : "Copy link"}
            </button>
            {copied === "no" ? (
              <input readOnly value={url()} aria-label="The link" className="field" onFocus={(event) => event.currentTarget.select()} autoFocus />
            ) : null}
            {message ? (
              <Link href={message} className="button w-full" data-acts onClick={close}>
                Send in a message
              </Link>
            ) : null}
            {native ? (
              <button type="button" className="button w-full" onClick={() => void shareElsewhere()}>
                Share to another app
              </button>
            ) : null}
            <button type="button" className="button button-quiet w-full" onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
