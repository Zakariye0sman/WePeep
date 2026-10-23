// The heatmap over the Leaflet map (the owner, 22 October 2026: "use a Dynamic Heatmaps"): where posts are thick on
// the ground the map glows, from the site's green through lime and amber to red. One new post is a soft green, a few in
// one spot amber, many red; an older post adds less (heatWeight). Each post's glow reaches well past its bubble, so that
// a place's own posts glow around it. It is redrawn as the map comes to rest and as the posts it is given change (the
// time chosen on the map, components/maps/news-map.tsx), hidden while the map zooms (it was drawn for the zoom before), and
// fades as the map is brought close, where the markers say it better. Drawn on a canvas of its own, under the markers.
// (Mapbox has a heatmap of its own, given the same colours and reach: maps/mapbox-engine.ts.)
//
// The way of drawing it is simpleheat's: each post a soft grey round, how dark they make each pixel then coloured from
// the gradient. Its licence:
/*! Heatmap drawing adapted from simpleheat, https://github.com/mourner/simpleheat
 *  Copyright (c) 2015, Vladimir Agafonkin. All rights reserved.
 *  Redistribution and use in source and binary forms, with or without modification, are permitted provided that the
 *  following conditions are met:
 *  1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following
 *     disclaimer.
 *  2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the
 *     following disclaimer in the documentation and/or other materials provided with the distribution.
 *  THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,
 *  INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 *  DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
 *  SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 *  SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY,
 *  WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 *  OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */
import type * as Leaflet from "leaflet";

import type { HeatPoint } from "@/components/maps/engine";

/** The colours, by how much the posts at a spot add up to: a little a soft green, then lime and amber, and red for
 *  many. (The first stop is above 0: Mapbox's gradient has one of its own at 0.) */
export const HEAT_COLOURS: [number, string][] = [
  [0.02, "rgba(3, 130, 69, 0)"],
  [0.2, "rgba(3, 130, 69, 0.85)"],
  [0.45, "#a3e635"],
  [0.7, "#f59e0b"],
  [1, "#dc2626"],
];
/** How much one new post adds at its spot, of the whole gradient (an older one less: its weight). */
export const ONE_POST = 0.3;
/** How far a post's glow reaches, in pixels: its round and the soft edge around it, well past its bubble (56 across). */
const RADIUS = 48;
const BLUR = 24;
export const HEAT_REACH = RADIUS + BLUR;

/** How strongly the heat is shown: fully out to HEAT_FULL_UNTIL (Leaflet's zooms), fading to nothing by HEAT_GONE_AT,
 *  about the slider's closest on a phone, where the bubbles say it better. Mapbox's heat fades over the same zooms. */
export const HEAT_OPACITY = 0.85;
export const HEAT_FULL_UNTIL = 11;
export const HEAT_GONE_AT = 15;

export function heatOpacityAt(zoom: number): number {
  if (zoom <= HEAT_FULL_UNTIL) return HEAT_OPACITY;
  if (zoom >= HEAT_GONE_AT) return 0;
  return (HEAT_OPACITY * (HEAT_GONE_AT - zoom)) / (HEAT_GONE_AT - HEAT_FULL_UNTIL);
}

function soft(radius: number, blur: number): HTMLCanvasElement {
  const round = document.createElement("canvas");
  const whole = radius + blur;
  round.width = round.height = whole * 2;
  const pen = round.getContext("2d")!;
  // (the round is drawn off the canvas and only its blurred shadow falls on it)
  pen.shadowOffsetX = pen.shadowOffsetY = whole * 2;
  pen.shadowBlur = blur;
  pen.shadowColor = "black";
  pen.beginPath();
  pen.arc(-whole, -whole, radius, 0, Math.PI * 2, true);
  pen.closePath();
  pen.fill();
  return round;
}

function palette(): Uint8ClampedArray {
  const strip = document.createElement("canvas");
  strip.width = 1;
  strip.height = 256;
  const pen = strip.getContext("2d")!;
  const gradient = pen.createLinearGradient(0, 0, 0, 256);
  for (const [at, colour] of HEAT_COLOURS) gradient.addColorStop(at, colour);
  pen.fillStyle = gradient;
  pen.fillRect(0, 0, 1, 256);
  return pen.getImageData(0, 0, 1, 256).data;
}

/** Whether the browser gives back what is on a canvas: one just emptied must read back empty. Some browsers, against
 *  fingerprinting (Tor Browser's, Mullvad's, LibreWolf), give back white or noise instead; then there is no heat, rather
 *  than a sheet of white or of static over the map. (A little noise, as Brave and Safari add, is let through.) */
function readsBack(pen: CanvasRenderingContext2D, width: number): boolean {
  const probe = pen.getImageData(0, 0, Math.min(8, width), 1).data;
  for (let at = 3; at < probe.length; at += 4) if (probe[at] > 16) return false;
  return true;
}

/** Adds the heat to a Leaflet map: `set` gives it the posts to glow for; `remove` takes it away. */
export function addHeat(L: typeof Leaflet, map: Leaflet.Map): { set(points: readonly HeatPoint[]): void; remove(): void } {
  const canvas = L.DomUtil.create("canvas", "map-heat leaflet-zoom-hide") as HTMLCanvasElement;
  canvas.style.pointerEvents = "none";
  canvas.setAttribute("aria-hidden", "true");
  map.getPanes().overlayPane.appendChild(canvas);
  const round = soft(RADIUS, BLUR);
  const colours = palette();
  let points: readonly HeatPoint[] = [];

  const draw = () => {
    const size = map.getSize();
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
    canvas.width = size.x;
    canvas.height = size.y;
    canvas.style.visibility = "";
    const opacity = heatOpacityAt(map.getZoom());
    canvas.style.opacity = String(opacity);
    if (!opacity || points.length === 0 || !size.x || !size.y) return;
    const pen = canvas.getContext("2d", { willReadFrequently: true })!;
    if (!readsBack(pen, size.x)) return;
    for (const point of points) {
      const at = map.latLngToContainerPoint([point.latitude, point.longitude]);
      if (at.x < -HEAT_REACH || at.y < -HEAT_REACH || at.x > size.x + HEAT_REACH || at.y > size.y + HEAT_REACH) continue;
      pen.globalAlpha = Math.min(1, Math.max(0.03, ONE_POST * point.weight));
      pen.drawImage(round, at.x - HEAT_REACH, at.y - HEAT_REACH);
    }
    const image = pen.getImageData(0, 0, size.x, size.y);
    const pixels = image.data;
    for (let index = 3; index < pixels.length; index += 4) {
      const strength = pixels[index] * 4;
      if (!strength) continue;
      pixels[index - 3] = colours[strength];
      pixels[index - 2] = colours[strength + 1];
      pixels[index - 1] = colours[strength + 2];
      pixels[index] = Math.min(255, colours[strength + 3] * 1.1);
    }
    pen.putImageData(image, 0, 0);
  };
  // (from the moment the map starts to zoom, by fingers, the wheel or the slider, until it comes to rest, the heat drawn
  // for the zoom before is hidden: Leaflet hides it only for its own animation, not under a pinch)
  const hide = () => {
    canvas.style.visibility = "hidden";
  };
  map.on("zoomstart", hide);
  map.on("moveend", draw);
  map.on("resize", draw);
  draw();
  return {
    set(next) {
      points = next;
      draw();
    },
    remove() {
      map.off("zoomstart", hide);
      map.off("moveend", draw);
      map.off("resize", draw);
      canvas.remove();
    },
  };
}
