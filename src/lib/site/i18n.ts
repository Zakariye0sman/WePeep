// The app in other languages (the owner, 5 November 2026: "the app's text in other languages", as every major platform
// has). Each language is a list of phrases, the English phrase to what it says in that language (lib/site/words-es.ts):
// whatever is not in the list yet is shown in English, so a screen is never blank or broken while its words are being
// translated. Posts themselves are translated on request, separately (lib/posts/translation.ts).
//
// Which language: the one someone signed in chose (Settings, Appearance: User.language), or else their phone's own,
// from what the browser says it reads (Accept-Language). Nothing is kept in a cookie for it: a reader who never signs in
// has none at all (the Cookie Policy). This file needs nothing from the server, so the phone uses it too.
import { ES } from "@/lib/site/words-es";

export const LANGUAGES = { en: "English", es: "Español" } as const;
export type Lang = keyof typeof LANGUAGES;

export const isLang = (value: unknown): value is Lang => typeof value === "string" && Object.hasOwn(LANGUAGES, value);

/** The language to show: the one chosen, or the first the phone reads that the app has, or English. */
export function langFrom(chosen: string | null | undefined, accept: string | null | undefined): Lang {
  if (isLang(chosen)) return chosen;
  const asked = (accept ?? "")
    .split(",")
    .map((part) => {
      const [tag, ...rest] = part.trim().split(";");
      const weight = Number(rest.find((one) => one.trim().startsWith("q="))?.trim().slice(2) ?? 1);
      return { tag: tag.trim().toLowerCase().split("-")[0], weight: Number.isFinite(weight) ? weight : 0 };
    })
    .filter((one) => one.tag && one.weight > 0)
    .sort((one, other) => other.weight - one.weight);
  const found = asked.find((one) => isLang(one.tag));
  return found ? (found.tag as Lang) : "en";
}

const PHRASES: Record<Exclude<Lang, "en">, Readonly<Record<string, string>>> = { es: ES };

/** What goes into a phrase where it says {name}: "{count} new posts" with { count: 3 }. */
export type Values = Readonly<Record<string, string | number>>;

/** A phrase in a language: its translation, or the English itself where there is none yet; with its values put in. */
export function translate(lang: Lang, phrase: string, values?: Values): string {
  const said = lang === "en" ? phrase : PHRASES[lang][phrase] ?? phrase;
  return values ? said.replace(/\{(\w+)\}/g, (whole, key: string) => (Object.hasOwn(values, key) ? String(values[key]) : whole)) : said;
}

/** The words of a page: each English phrase in its language, with its values. */
export type Words = (phrase: string, values?: Values) => string;
