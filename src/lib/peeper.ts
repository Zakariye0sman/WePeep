// Where Peeper (components/peeper/peeper.tsx) may be, and where it may not (the owner, 12 November 2026): never on
// breaking news, an emergency, a tragedy or graphic content, and never on or near a post's label or how well supported
// it is. A screen that is any of those carries SERIOUS on something in it (`<main data-serious>`, or any element), and
// what shows Peeper on every screen (the pull to refresh, the loading at the end of a feed) shows something plainer
// there. (Nothing here reads a database: what runs in the browser uses it.)

/** The attribute a serious screen carries. */
export const SERIOUS = "data-serious";

/** Whether the screen showing now is serious (in the browser; on the server, as nothing is known, it is). */
export function seriousScreen(): boolean {
  if (typeof document === "undefined") return true;
  return document.querySelector(`[${SERIOUS}]`) !== null;
}
