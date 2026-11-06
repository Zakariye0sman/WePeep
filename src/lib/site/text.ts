// Small text helpers shared by the server and the browser.

/** A name as an address: lowercase letters, digits and dashes. "Ashby-on-Wold" -> "ashby-on-wold". */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export type Sentence = { text: string; start: number; end: number };

/**
 * The sentences of a text, each with where it sits (offsets into the original string), so a sentence can be marked as a
 * claim and the mark drawn back on exactly those characters. Leading and trailing space is not part of a sentence.
 */
export function splitSentences(text: string): Sentence[] {
  const sentences: Sentence[] = [];
  const add = (start: number, end: number) => {
    const raw = text.slice(start, end);
    const lead = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (trimmed) sentences.push({ text: trimmed, start: start + lead, end: start + lead + trimmed.length });
  };
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
    for (const part of segmenter.segment(text)) add(part.index, part.index + part.segment.length);
  } else {
    let start = 0;
    const boundary = /[.!?]+["')\]]*\s+|\n+/g;
    for (let match = boundary.exec(text); match; match = boundary.exec(text)) {
      add(start, match.index + match[0].length);
      start = match.index + match[0].length;
    }
    add(start, text.length);
  }
  return sentences;
}

/** A post on this site, given as a link to it: its id, so it is cited as a post rather than as an outside page. */
export function ownPostId(url: string, origin: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== new URL(origin).origin) return null;
    return /^\/post\/([A-Za-z0-9_-]{1,64})\/?$/.exec(parsed.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** The registrable-looking host of an address, for naming its source: "https://www.Example.org/a" -> "example.org". */
/** A link as it is shown: its site and its path ("instagram.com/ashbynews"), not the whole address; shortened if long. */
export function linkWords(url: string): string {
  const host = hostOf(url);
  if (!host) return url;
  const path = new URL(url).pathname.replace(/\/+$/, "");
  const words = `${host}${path}`;
  return words.length > 42 ? `${words.slice(0, 41)}…` : words;
}

export function hostOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}
