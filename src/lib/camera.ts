// The camera's numbers: what is asked of it, how far it zooms, and what fingers on its picture mean. (In a file of
// its own, with nothing from the browser in it, so that the camera screen's rules can be tested without a camera.)

export type Facing = "user" | "environment";

/**
 * What is asked of the camera. The size is given the long way round (1280 by 720) on purpose. A phone's camera is
 * described lying on its side, and a phone held upright turns the picture itself, to 720 by 1280. Asked for the tall
 * way round, the browser cuts a tall strip out of the middle of the wide picture, and everything looks far too close.
 */
export function cameraAsk(facing: Facing): MediaStreamConstraints {
  return { video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true };
}

/**
 * How far a camera zooms, in the camera's own numbers (some count 1 to 8, some 100 to 400). `unit` is the number it
 * stood at when it was opened, which is what the screen calls "1×". `native` is whether the zoom is the camera's own.
 */
export type ZoomRange = { min: number; max: number; step: number; unit: number; native: boolean };

/** For a camera that cannot zoom by itself: its picture is enlarged instead, up to four times. */
export const PICTURE_ZOOM: ZoomRange = { min: 1, max: 4, step: 0, unit: 1, native: false };

/** The camera's own zoom, from what its track says it can do and where it stands now; null when it has none. */
export function zoomRangeOf(capabilities: unknown, now: unknown): ZoomRange | null {
  const zoom = (capabilities as { zoom?: { min?: unknown; max?: unknown; step?: unknown } } | null | undefined)?.zoom;
  if (!zoom || typeof zoom !== "object") return null;
  const { min, max, step } = zoom;
  if (typeof min !== "number" || typeof max !== "number" || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
  const unit = typeof now === "number" && now > 0 && now >= min && now <= max ? now : min;
  if (!(unit > 0)) return null;   // (nothing to call "1×")
  return { min, max, step: typeof step === "number" && step > 0 ? step : 0, unit, native: true };
}

/** A zoom the camera can be set to: within its range, and on one of its steps when it has steps. */
export function clampZoom(zoom: number, range: ZoomRange): number {
  const within = Math.min(range.max, Math.max(range.min, Number.isFinite(zoom) ? zoom : range.unit));
  if (!range.step) return within;
  const stepped = range.min + Math.round((within - range.min) / range.step) * range.step;
  return Math.min(range.max, Math.max(range.min, Number(stepped.toFixed(6))));
}

/** Where a pinch puts the zoom: two fingers twice as far apart as they began is twice as close. */
export function pinched(from: number, began: number, now: number, range: ZoomRange): number {
  if (!(began > 0) || !(now > 0)) return clampZoom(from, range);
  return clampZoom(from * (now / began), range);
}

/** Where a press of "Zoom in" or "Zoom out" puts it: the next half (1×, 1.5×, 2×...), or the end of the range. */
export function stepZoom(zoom: number, direction: 1 | -1, range: ZoomRange): number {
  const halves = (zoom / range.unit) * 2;
  const next = direction > 0 ? Math.floor(halves + 1e-6) + 1 : Math.ceil(halves - 1e-6) - 1;
  const to = clampZoom((next / 2) * range.unit, range);
  // (a camera whose own steps are wider than a half must still move when it is asked to)
  return to === zoom && range.step ? clampZoom(zoom + direction * range.step, range) : to;
}

/** How it is shown: "1×", "2.5×". */
export function zoomLabel(zoom: number, range: ZoomRange): string {
  return `${Math.round((zoom / range.unit) * 10) / 10}×`;
}

/** The part of a picture that is kept when it is enlarged: its middle, in its own shape. */
export function middleOf(width: number, height: number, times: number): { x: number; y: number; width: number; height: number } {
  const by = Math.max(1, times);
  const kept = { width: width / by, height: height / by };
  return { x: (width - kept.width) / 2, y: (height - kept.height) / 2, ...kept };
}

/** Where a finger was, and when (as the device stamps it, in milliseconds). */
export type Press = { at: number; x: number; y: number };

/** A tap: a finger down and up again quickly, in the same place. */
export function isTap(down: Press, up: Press): boolean {
  return up.at - down.at <= 300 && Math.hypot(up.x - down.x, up.y - down.y) <= 16;
}

/** A double tap: a second tap soon after the first, and near it. */
export function isDoubleTap(first: Press, second: Press): boolean {
  return second.at - first.at <= 400 && Math.hypot(second.x - first.x, second.y - first.y) <= 48;
}
