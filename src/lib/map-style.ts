// The look of Google's map on Prosophic: the site's own colours (warm cream, or dark when the reader chose dark),
// quiet roads, and none of Google's own pins for shops and businesses, so that what is on the map is the news.
// (A Google "style" is a list of rules: which kind of feature, which part of it, and what to do to it. Google applies
// it to its map pictures; nothing of the page is sent to Google to do so.)

export type StyleRule = {
  featureType?: string;
  elementType?: string;
  stylers: Record<string, string | number>[];
};

type Colours = {
  land: string;
  park: string;
  water: string;
  waterText: string;
  road: string;
  roadEdge: string;
  highway: string;
  highwayEdge: string;
  border: string;
  text: string;
  halo: string;
};

const CREAM: Colours = {
  land: "#efe8d8",
  park: "#dde5cc",
  water: "#c4d7dc",
  waterText: "#5d7a83",
  road: "#fffdf8",
  roadEdge: "#ddd3bd",
  highway: "#f1dcc2",
  highwayEdge: "#d6b88f",
  border: "#b3a88f",
  text: "#57503f",
  halo: "#f7f2e7",
};

const DARK: Colours = {
  land: "#1d1a15",
  park: "#1f2a1c",
  water: "#102a30",
  waterText: "#6f9aa3",
  road: "#2d2922",
  roadEdge: "#3a352b",
  highway: "#4a4133",
  highwayEdge: "#5c513f",
  border: "#5c5545",
  text: "#b9af9c",
  halo: "#14120f",
};

function rules(colours: Colours): StyleRule[] {
  return [
    { elementType: "geometry", stylers: [{ color: colours.land }] },
    { elementType: "labels.text.fill", stylers: [{ color: colours.text }] },
    { elementType: "labels.text.stroke", stylers: [{ color: colours.halo }, { weight: 3 }] },
    // (no pins of Google's own: shops, businesses and the like are not the news)
    { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
    { featureType: "poi", stylers: [{ visibility: "off" }] },
    { featureType: "poi.park", elementType: "geometry", stylers: [{ visibility: "on" }, { color: colours.park }] },
    { featureType: "transit", stylers: [{ visibility: "off" }] },
    { featureType: "administrative", elementType: "geometry.stroke", stylers: [{ color: colours.border }] },
    { featureType: "administrative.land_parcel", stylers: [{ visibility: "off" }] },
    { featureType: "road", elementType: "geometry.fill", stylers: [{ color: colours.road }] },
    { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: colours.roadEdge }] },
    { featureType: "road.highway", elementType: "geometry.fill", stylers: [{ color: colours.highway }] },
    { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: colours.highwayEdge }] },
    { featureType: "road.local", elementType: "labels", stylers: [{ visibility: "simplified" }] },
    { featureType: "water", elementType: "geometry", stylers: [{ color: colours.water }] },
    { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: colours.waterText }] },
  ];
}

/** The map's look for the page's look: cream by default, dark when the reader chose dark. */
export function mapStyle(dark: boolean): StyleRule[] {
  return rules(dark ? DARK : CREAM);
}

/** The colour behind the map while its pictures are still coming (the land's own, so it does not flash grey). */
export const mapBackground = (dark: boolean): string => (dark ? DARK : CREAM).land;
