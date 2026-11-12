"use client";

// Sharing something (the owner, 15 October 2026: "There's no Share button anywhere"): one small window from the Share
// button, wherever there is something to share (a post, a clip, a profile, a place, a news story), with its link to
// copy, the phone's own share sheet (any app on it: messages, WhatsApp, mail), and, in the app, sending it to someone
// here in a private message. The website is for looking around, so it offers the first two and not the third.
//
// The link is always this site's own page for the thing, so that it opens here, and its title and picture come with
// it into the other app (lib/site/share.ts).
//
// Since 29 October 2026 (the owner's spec: "Share sheet with friend avatars on top, then copy link, repost and other
// apps"), in the app the people messaged most lately are along the top, a tap away from a message with the thing on it;
// and a post can be reposted from here.
//
// A post that is not confirmed asks first (the owner's spec, 29 October 2026: "'This hasn't been confirmed yet. Share
// anyway?' prompt before sharing unverified clips"), and so does one disputed or rated false. It never stops anyone.
import { translate, type Words } from "@/lib/site/i18n";
import Link from "next/link";
import { useId, useRef, useState, useSyncExternalStore } from "react";

import { Avatar } from "@/components/people/avatar";
import { watchedHere } from "@/components/posts/watched";
import { useViewer } from "@/components/shell/signed-in";
import { toast } from "@/components/shell/toasts";
import { labelWords, type PostStatus, type Stance } from "@/lib/posts/labels";
import { useT } from "@/components/shell/language";

type Person = { username: string; displayName: string | null; avatarId: string | null };

/**
 * What is asked before a post with this label is shared (or reposted: `verb`), or null (confirmed, or an opinion nobody
 * disputes).
 */
export function shareWarning(status: PostStatus | null | undefined, stance: Stance | null = null, verb = "Share", t: Words = (phrase, values) => translate("en", phrase, values)): string | null {
  if (!status) return null;
  const words = labelWords(status, stance);
  if (words === "Unverified") return t("This hasn't been confirmed yet. {verb} anyway?", { verb: t(verb) });
  if (words === "Disputed") return t("This has been disputed. {verb} anyway?", { verb: t(verb) });
  if (words === "False") return t("This has been rated false. {verb} anyway?", { verb: t(verb) });
  return null;
}

const never = () => () => {};
/** Whether this device has a share sheet a page may open (phones mostly; some computers). */
const canShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

/**
 * Copies words: the link to a page of this site, or the code that shows a post on another. Whether they were copied.
 * (`within`: an open window the page behind cannot be chosen from, where the older way's box must go.)
 */
async function copyText(text: string, within?: HTMLElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No clipboard to write to here, or it was refused (some apps' own browsers): the older way, through a box
    // chosen out of sight
    const box = document.createElement("textarea");
    box.value = text;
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

export function ShareButton({ path, title, text, message, look = "button", className = "", label = "Share", status, stance = null, repost, embed, qr = null }: {
  /** The page on this site to share: "/post/abc", "/u/someone". */
  path: string;
  title: string;
  /** A line about it, for the share sheet. */
  text?: string;
  /** Where "Send in a message" goes (the new-message page with this thing on it), or nothing. */
  message?: string | null;
  look?: Look;
  className?: string;
  /** What the button says, where "Share" would not (Search's "Invite friends", one's own profile's "Share profile"). */
  label?: string;
  /** A post's label, and whether it is an opinion: one not confirmed asks first (`shareWarning`). */
  status?: PostStatus | null;
  stance?: Stance | null;
  /** A post that may be reposted from here (not by its own author). */
  repost?: { postId: string; authorId: string };
  /** The code that shows a post on another website, with its label (lib/site/embed.ts), or nothing. */
  embed?: string;
  /**
   * A QR code of its address (an SVG drawn by the page), shown at the top of the window: one's own profile's "Share
   * profile", as Instagram's (the owner, 7 November 2026).
   */
  qr?: string | null;
}) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const [embedCopied, setEmbedCopied] = useState<"yes" | "no" | null>(null);
  const warning = shareWarning(status, stance, "Share", t);
  /** The warning was answered "Share anyway" (asked again each time the window opens). */
  const [anyway, setAnyway] = useState(false);
  const viewer = useViewer();
  /** The people messaged most lately, fetched when the window opens (none for someone not signed in). */
  const [people, setPeople] = useState<Person[]>([]);
  /**
   * Whether this phone has opened the post, read as the window opens: it is kept on the phone alone
   * (components/posts/watched.tsx), so the server cannot know it, and read while the page is drawn it made the server's
   * page and the phone's differ (React then draws the whole page again, and a tap made meanwhile is lost).
   */
  const [openedHere, setOpenedHere] = useState(true);
  const native = useSyncExternalStore(never, canShare, () => false);
  const url = () => new URL(path, window.location.origin).toString();

  function open() {
    setCopied(null);
    setEmbedCopied(null);
    setAnyway(false);
    if (repost) setOpenedHere(watchedHere(repost.postId));
    dialog.current?.showModal();
    if (message && viewer) {
      void fetch("/api/messages/people", { cache: "no-store" })
        .then((answer) => (answer.ok ? (answer.json() as Promise<{ people: Person[] }>) : { people: [] }))
        .then((got) => setPeople(got.people))
        .catch(() => undefined);
    }
  }
  /** Reposts the post, or takes the repost back (with Undo: components/shell/toasts.tsx). */
  async function switchRepost(): Promise<boolean> {
    const answer = await fetch(`/api/posts/${encodeURIComponent(repost!.postId)}/repost`, { method: "POST" });
    if (!answer.ok) throw new Error(((await answer.json().catch(() => null)) as { error?: string } | null)?.error ?? t("That could not be done just now."));
    return ((await answer.json()) as { reposted: boolean }).reposted;
  }
  async function reposting() {
    close();
    try {
      const now = await switchRepost();
      toast(now ? { text: t("Reposted: it is on your profile now") } : { text: t("Repost taken back"), undo: () => switchRepost() });
    } catch (error) {
      toast({ text: error instanceof Error ? error.message : t("That could not be done just now.") });
    }
  }
  function close() {
    dialog.current?.close();
  }
  async function copy() {
    // (failing every way, the link is shown, chosen, to be copied by hand)
    setCopied((await copyText(url(), dialog.current)) ? "yes" : "no");
  }
  async function copyEmbed() {
    setEmbedCopied((await copyText(embed!, dialog.current)) ? "yes" : "no");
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
          {t(label)}
        </button>
      ) : look === "clip" ? (
        // (in the clips, down the side: the icon alone, as the like and the comments beside it)
        <button type="button" className={`flex h-11 w-11 items-center justify-center rounded-full text-white bg-black/35 ${className}`} onClick={open} aria-label={t("Share")} title={t("Share")}>
          {icon}
        </button>
      ) : (
        <button type="button" className={`flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:bg-surface hover:text-ink ${className}`} onClick={open} aria-label={t("Share")} title={t("Share")}>
          {icon}
        </button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClick={(event) => event.target === dialog.current && close()}
        className="m-auto mb-0 w-full max-w-md rounded-t-2xl bg-raised p-0 text-ink shadow-2xl backdrop:bg-black/60 sm:mb-auto sm:rounded-2xl"
      >
        {/* (the padding is inside: a tap on the dialog itself is a tap beside it, which closes it) */}
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <h2 id={heading} className="truncate font-semibold">{title}</h2>
          {warning && !anyway ? (
            <div className="mt-3 grid gap-2" data-share-warning>
              <p className="font-semibold">{warning}</p>
              <p className="text-sm text-ink-soft">{t("Sharing it passes it on to people who may not see its label.")}</p>
              <button type="button" className="button w-full" onClick={() => setAnyway(true)} autoFocus>
                {t("Share anyway")}
              </button>
              <Link href={`${path}#context`} className="button button-quiet w-full" onClick={close}>
                {t("See what is known")}
              </Link>
              <button type="button" className="button button-quiet w-full" onClick={close}>
                {t("Cancel")}
              </button>
            </div>
          ) : (
            <div className="mt-3 grid gap-2">
              {qr ? (
                <figure className="mb-1 flex flex-col items-center" data-share-code>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture drawn on the page from the address being shared */}
                  <img src={`data:image/svg+xml;utf8,${encodeURIComponent(qr)}`} alt="A code that opens it on another phone" width={192} height={192} className="h-48 w-48 rounded-xl border border-rule bg-white p-1" />
                  <figcaption className="hint mt-2 text-center">{t("Scan it with a phone's camera to open it.")}</figcaption>
                </figure>
              ) : null}
              {message && people.length ? (
                <ul className="-mx-4 mb-1 flex gap-3 overflow-x-auto px-4 pb-1" aria-label={t("Send to")} data-acts>
                  {people.map((person) => (
                    <li key={person.username} className="shrink-0">
                      <Link href={`${message}&to=${encodeURIComponent(person.username)}`} className="flex w-16 flex-col items-center gap-1 text-center text-xs" onClick={close}>
                        <Avatar person={person} size={48} />
                        <span className="w-full truncate">{person.displayName || `@${person.username}`}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              <button type="button" className="button w-full" onClick={() => void copy()} aria-live="polite">
                {t(copied === "yes" ? "Link copied" : "Copy link")}
              </button>
              {copied === "no" ? (
                <input readOnly value={url()} aria-label={t("The link")} className="field" onFocus={(event) => event.currentTarget.select()} autoFocus />
              ) : null}
              {/* (for a news website: the post in a frame, with its label as it is here, kept up to date) */}
              {embed ? (
                <>
                  <button type="button" className="button w-full" onClick={() => void copyEmbed()} aria-live="polite">
                    {t(embedCopied === "yes" ? "Embed code copied" : "Copy embed code")}
                  </button>
                  {embedCopied === "no" ? (
                    <textarea readOnly value={embed} aria-label={t("The embed code")} rows={3} className="field" onFocus={(event) => event.currentTarget.select()} autoFocus />
                  ) : null}
                  {embedCopied ? <p className="hint">{t("Put it in your website's page where the post should be. Its label there changes when it changes here.")}</p> : null}
                </>
              ) : null}
              {message ? (
                <Link href={message} className="button w-full" data-acts data-online-only={t("Sending it in a message needs a connection.")} onClick={close}>
                  {t("Send in a message")}
                </Link>
              ) : null}
              {repost && viewer && viewer.id !== repost.authorId ? (
                <>
                  {/* (the spec's "Read before sharing": asked of this phone alone, components/posts/watched.tsx) */}
                  {openedHere ? null : <p className="text-sm text-ink-soft" data-read-first>{t("You have not opened this yet.")} <Link href={path} className="link" onClick={close}>{t("Want to watch it first?")}</Link></p>}
                  <button type="button" className="button w-full" onClick={() => void reposting()} data-acts>
                    {t("Repost")}
                  </button>
                </>
              ) : null}
              {native ? (
                <button type="button" className="button w-full" onClick={() => void shareElsewhere()}>
                  {t("Share to another app")}
                </button>
              ) : null}
              <button type="button" className="button button-quiet w-full" onClick={close}>
                {t("Cancel")}
              </button>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
