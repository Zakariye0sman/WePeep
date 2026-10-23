// The credit in a map's corner: whose data the map is drawn from ("© OpenStreetMap contributors"), linked to their
// licence. It is the condition on which OpenStreetMap's data and map pictures may be used, and their own rules say
// how it may be shown (osmfoundation.org/wiki/Licence/Attribution_Guidelines, "Interactive maps"; and the rules of
// their tile server, operations.osmfoundation.org/policies/tiles, which say in so many words not to hide it beneath
// anything, behind a switch, or off the screen, and that a site that does may be cut off without notice):
//
//   - it is there, readable, when the map is in front of the reader, without their having to do anything;
//   - it may then fold away: after five seconds, or when the reader moves, presses or zooms the map;
//   - folded, it must still be found by someone who looks for it: the "i" in the corner brings it back.
//
// That is as little as the credit may be seen. It must not be hidden outright, put under the map, or left out.
// (Leaflet, which only draws the map, asks for no credit on it; its own corner control, which names Leaflet first
// and cannot fold, is not used.)

/** How long the credit is read before it folds by itself. Their rule says five seconds: a little over, to be sure. */
export const CREDIT_OPEN_MS = 6000;
const LOOK_EVERY_MS = 500;

export const CREDIT_HTML = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
/** The "i" that folds the credit and brings it back. (Drawn, not lettered: a letter would have every map fetch a typeface for it.) */
const INFO = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/></svg>';

/** Puts the credit on a map. Gives back what undoes it (its timer and what it listens for), for when the map goes. */
export function addMapCredit(L: typeof import("leaflet"), map: import("leaflet").Map): () => void {
  const box = L.DomUtil.create("div", "map-credit");
  box.innerHTML = `<span class="map-credit-text">${CREDIT_HTML}</span><button type="button" class="map-credit-button" aria-label="Whose map data this is" title="Map data">${INFO}</button>`;
  const button = box.querySelector("button")!;
  const container = map.getContainer();
  let looking: ReturnType<typeof setInterval> | null = null;
  /** For how long it has been open where it could be read. */
  let readFor = 0;

  /** Whether the credit can be read just now: the page is being looked at, and nothing is on top of the credit. */
  const readable = (): boolean => {
    if (document.visibilityState !== "visible") return false;
    const at = box.getBoundingClientRect();
    if (at.width === 0 || at.height === 0) return false;
    const onTop = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2);   // (none: it is off the screen)
    return onTop !== null && box.contains(onTop);
  };
  const fold = () => {
    if (looking) clearInterval(looking);
    looking = null;
    box.dataset.open = "false";
    button.setAttribute("aria-expanded", "false");
  };
  const open = () => {
    box.dataset.open = "true";
    button.setAttribute("aria-expanded", "true");
    readFor = 0;
    if (looking) clearInterval(looking);
    // Its time runs only while it can be read (a notice lying over it, or the map not yet scrolled to, does not use
    // it up), and it is not folded from under someone pointing at it or come to its link with the keyboard.
    looking = setInterval(() => {
      if (!readable()) return;
      readFor += LOOK_EVERY_MS;
      if (readFor >= CREDIT_OPEN_MS && !box.matches(":hover, :focus-within")) fold();
    }, LOOK_EVERY_MS);
  };
  button.addEventListener("click", () => (box.dataset.open === "true" ? fold() : open()));
  // (a press on the credit is not a press on the map)
  L.DomEvent.disableClickPropagation(box);
  L.DomEvent.disableScrollPropagation(box);
  const control = new L.Control({ position: "bottomright" });
  control.onAdd = () => box;
  control.addTo(map);

  // The reader using the map: moving it, pressing it, zooming it. (Not the page itself, which also moves the map; and
  // not while the credit could not be read anyway.)
  const used = (event: Event) => {
    if (box.dataset.open === "true" && !(event.target instanceof Node && box.contains(event.target)) && readable()) fold();
  };
  const uses = ["pointerdown", "wheel", "keydown"] as const;
  for (const name of uses) container.addEventListener(name, used, { passive: true });
  open();

  return () => {
    if (looking) clearInterval(looking);
    for (const name of uses) container.removeEventListener(name, used);
  };
}
