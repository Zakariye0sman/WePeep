"use client";

// The page's language on the phone (lib/site/i18n.ts): given by the layout, read by any part of the page that has words
// (useT), and chosen in Settings (LanguageChoice), kept with the account.
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useTransition } from "react";

import { languageAction } from "@/app/actions";
import { LANGUAGES, translate, type Lang, type Words } from "@/lib/site/i18n";

const Language = createContext<Lang>("en");

export function LanguageProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <Language value={lang}>{children}</Language>;
}

/** Words in the page's language: each English phrase as it is said in it (or the English, where there is none yet). */
export function useT(): Words {
  const lang = useContext(Language);
  // (the same function for as long as the language is the same, so a callback or an effect that uses it need not run again)
  return useCallback<Words>((phrase, values) => translate(lang, phrase, values), [lang]);
}

/** The page's language itself (for times and dates said in it: lib/site/format.ts). */
export function useLang(): Lang {
  return useContext(Language);
}

/** Settings, Appearance: the language the app is shown in, or the phone's. `chosen`: what is kept now (null: the phone's). */
export function LanguageChoice({ chosen }: { chosen: Lang | null }) {
  const t = useT();
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  return (
    <label className="flex items-center justify-between gap-3">
      <span>{t("Language")}</span>
      <select
        className="field w-auto py-1"
        defaultValue={chosen ?? ""}
        disabled={saving}
        onChange={(event) => {
          const to = event.target.value || null;
          startSaving(async () => {
            await languageAction(to);
            router.refresh();
          });
        }}
        data-language
      >
        <option value="">{t("Your phone's language")}</option>
        {(Object.keys(LANGUAGES) as Lang[]).map((lang) => (
          <option key={lang} value={lang} lang={lang}>{LANGUAGES[lang]}</option>
        ))}
      </select>
    </label>
  );
}
