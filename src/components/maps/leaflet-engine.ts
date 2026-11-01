// The map drawn with Leaflet, over OpenStreetMap tiles that this site serves itself (app/map/tiles), so the reader's
// browser talks to nobody else; in Prosophic's own colours (globals.css: "Maps"), with OpenStreetMap's credit in its
// corner (components/maps/map-credit.ts has the rules it keeps to). What the Discover page needs of it: maps/engine.ts.
import { BUBBLE, OFFICIAL_MARK, bubbleHtml, officialHtml } from "@/components/maps/bubble";
import { nudgeFor, type OpenEngine } from "@/components/maps/engine";
import { addHeat } from "@/components/maps/leaflet-heat";
import { addMapCredit } from "@/components/maps/map-credit";
import { bubbleName } from "@/lib/places/news-map";

export const openLeafletMap: OpenEngine = async (element, events) => {
  const L = await import("leaflet");
  // (somewhere to start, so that it can be asked where it is before the page puts it where it belongs)
  const map = L.map(element, { zoomControl: false, attributionControl: false, zoomSnap: 0, minZoom: 2, maxZoom: 18, worldCopyJump: true, center: [0, 0], zoom: 2 });
  L.tileLayer("/map/tiles/{z}/{x}/{y}.png", { maxZoom: 18 }).addTo(map);
  const dropCredit = addMapCredit(L, map);
  // (the heat under the markers: maps/leaflet-heat.ts)
  const heat = addHeat(L, map);
  const layer = L.layerGroup().addTo(map);
  const officialLayer = L.layerGroup().addTo(map);
  map.on("moveend", () => events.moved());   // (the end of a zoom is one too)
  map.on("click", () => events.pressed());

  return {
    setView: (center, zoom) => void map.setView([center.latitude, center.longitude], zoom, { animate: false }),
    zoomTo: (zoom) => void map.setZoom(zoom, { animate: false }),
    state: () => ({ zoom: map.getZoom(), latitude: map.getCenter().lat, across: Math.max(1, Math.min(map.getSize().x, map.getSize().y)) }),
    draw(bubbles, onPress) {
      layer.clearLayers();
      for (const bubble of bubbles) {
        const name = bubbleName(bubble);
        const marker = L.marker([bubble.latitude, bubble.longitude], {
          icon: L.divIcon({ className: "news-bubble", html: bubbleHtml(bubble), iconSize: [BUBBLE, BUBBLE], iconAnchor: [BUBBLE / 2, BUBBLE / 2] }),
          keyboard: true,
          title: name,
          riseOnHover: true,
        });
        marker.on("click", () => onPress(bubble));
        marker.addTo(layer);
        marker.getElement()?.setAttribute("aria-label", name);
      }
    },
    heat: (points) => heat.set(points),
    official(marks, onPress) {
      officialLayer.clearLayers();
      for (const mark of marks) {
        const marker = L.marker([mark.latitude, mark.longitude], {
          icon: L.divIcon({ className: "official-mark", html: officialHtml(mark.kind), iconSize: [OFFICIAL_MARK, OFFICIAL_MARK], iconAnchor: [OFFICIAL_MARK / 2, OFFICIAL_MARK / 2] }),
          keyboard: true,
          title: mark.name,
        });
        marker.on("click", () => onPress(mark.id));
        marker.addTo(officialLayer);
        marker.getElement()?.setAttribute("aria-label", mark.name);
      }
    },
    keepInView(position) {
      const size = map.getSize();
      const by = nudgeFor(map.latLngToContainerPoint([position.latitude, position.longitude]), size.x, size.y);
      if (by.x || by.y) map.panBy([by.x, by.y]);
    },
    resized: () => void map.invalidateSize({ pan: false }),
    destroy() {
      dropCredit();
      heat.remove();
      map.remove();
    },
  };
};
