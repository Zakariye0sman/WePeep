// Languages, for translating posts (lib/posts/translation.ts, components/posts/translate-post.tsx): shared by the browser and the
// site, so nothing here reaches the database. A language is its ISO 639-1 code ("en", "so", "ar"); what it is called
// comes from the browser's or the server's own list (Intl.DisplayNames), so no table of names is kept here.

/** The language of a tag a device gives ("en-GB" is "en"). */
export function baseLanguage(tag: string): string {
  return tag.trim().toLowerCase().split(/[-_]/)[0] ?? "";
}

const known = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
  } catch {
    return null;
  }
})();

/** Whether this is a language a post can be in, or be translated into ("und", "not told", is not one). */
export function isLanguage(code: string): boolean {
  if (!/^[a-z]{2,3}$/.test(code) || code === "und" || code === "zxx" || code === "mul") return false;
  try {
    return known ? known.of(code) !== undefined : true;
  } catch {
    return false;
  }
}

/** What a language is called, in English by default ("so" is "Somali"); its code when nothing knows it. */
export function languageName(code: string, inLanguage = "en"): string {
  try {
    return new Intl.DisplayNames([inLanguage], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * The language to offer a translation into, from the reader's own (their device's, in order): null when the post is in
 * one of them, or its language is not known.
 */
export function translateInto(postLanguage: string | null, readerLanguages: readonly string[]): string | null {
  if (!postLanguage || !isLanguage(postLanguage)) return null;
  const theirs = readerLanguages.map(baseLanguage).filter(isLanguage);
  if (theirs.length === 0 || theirs.includes(postLanguage)) return null;
  return theirs[0];
}
