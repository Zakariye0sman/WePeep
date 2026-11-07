"use client";

// "Translate", under a post written in a language the reader's device is not in (lib/posts/translation.ts): the AI's
// translation shown below the original, said to be the AI's, and put away again. Only for a post whose language has
// been told; reading, not acting, so on the website as well as in the app.
import { useEffect, useState } from "react";

import { excerpt } from "@/lib/site/format";
import { languageName, translateInto } from "@/lib/posts/translation-rules";

type Shown = { from: string | null; to: string; headline: string | null; body: string };

/** `short`: on a card, the translation as long as the card's own text. `tone`: over a clip, in white. */
export function TranslatePost({ postId, language, short = false, tone = "page" }: { postId: string; language: string | null; short?: boolean; tone?: "page" | "dark" }) {
  const [into, setInto] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the reader's languages are known only in the browser
    setInto(translateInto(language, navigator.languages?.length ? navigator.languages : [navigator.language]));
  }, [language]);

  if (!into || !language) return null;

  async function translate() {
    if (shown) return setOpen((now) => !now);
    setBusy(true);
    setProblem(null);
    try {
      const answer = await fetch(`/api/posts/${encodeURIComponent(postId)}/translation?to=${encodeURIComponent(into!)}`, { cache: "no-store" });
      const data = (await answer.json().catch(() => null)) as (Shown & { same?: boolean; error?: string }) | null;
      if (!answer.ok || !data || data.error) throw new Error(data?.error ?? "The translation could not be made just now. Please try again in a moment.");
      if (data.same) return setInto(null);   // (it was in the reader's language after all)
      setShown(data);
      setOpen(true);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const dark = tone === "dark";
  return (
    <div className="mt-2" data-translate>
      <button type="button" className={`text-sm font-semibold underline underline-offset-4 ${dark ? "text-white" : "text-brand-ink"}`} onClick={() => void translate()} disabled={busy} aria-expanded={open} data-online-only="Translating needs a connection.">
        {busy ? "Translating…" : open ? "Hide the translation" : "Translate"}
      </button>
      {open && shown ? (
        <div lang={shown.to} className={`mt-2 border-l-2 pl-3 ${dark ? "border-white/60" : "border-rule-strong"}`}>
          <p className={`text-xs ${dark ? "text-white/80" : "text-ink-soft"}`}>Translated from {languageName(shown.from ?? language)} by AI</p>
          {shown.headline ? <p className="mt-1 font-semibold">{shown.headline}</p> : null}
          <p className="mt-1 whitespace-pre-wrap break-words">{short ? excerpt(shown.body, 200) : shown.body}</p>
        </div>
      ) : null}
      {problem ? <p role="alert" className={`mt-1 text-sm ${dark ? "font-semibold text-[#ffb4a8]" : "error"}`}>{problem}</p> : null}
    </div>
  );
}
