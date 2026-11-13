// Which way the camera faces, by the phone's compass (the owner, 13 November 2026: "camera-direction cones": on an
// event's map, each report recorded with WePeep's camera shows the way it was filmed). Read as a picture is taken or a
// recording ends, and sent with it as a compass bearing alone (0 to 359 degrees from north): never where the phone was.
//
// A phone says how it is turned (DeviceOrientationEvent: alpha about the vertical, beta tipped forward, gamma tilted
// sideways). The camera looks out of the back of the phone, so its direction is the phone's "into the screen" turned
// into the world's east and north (`headingOf`). An iPhone says its compass bearing itself (webkitCompassHeading),
// once the person has allowed it, which it asks only in answer to a press (`startHeading`, at the shutter). Held flat,
// the camera looks at the ground and has no bearing worth showing. (For the camera, components/camera/capture.tsx.)

type Turn = { alpha: number | null; beta: number | null; gamma: number | null; absolute?: boolean; webkitCompassHeading?: number };

let latest: { heading: number; at: number } | null = null;
let started = false;

/** How long a reading stays good: after this, the phone may have turned and said nothing. */
const FRESH_MS = 3000;

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * The bearing (degrees clockwise from north) the back camera faces, from how the phone is turned, or null when it
 * cannot be told: no reading, a reading not tied to north, or the phone held so flat that the camera faces the ground.
 */
export function headingOf(turn: Turn): number | null {
  if (typeof turn.webkitCompassHeading === "number" && Number.isFinite(turn.webkitCompassHeading)) {
    // (an iPhone's own bearing; only while it is held up, as for a picture of the street)
    if (turn.beta !== null && Math.abs(turn.beta) < 25) return null;
    return Math.round(((turn.webkitCompassHeading % 360) + 360) % 360) % 360;
  }
  if (!turn.absolute || turn.alpha === null || turn.beta === null || turn.gamma === null) return null;
  const [a, b, g] = [rad(turn.alpha), rad(turn.beta), rad(turn.gamma)];
  // (the phone's "into the screen", as the world's east and north: minus the third column of its turn, Z-X'-Y'')
  const east = -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g));
  const north = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g));
  if (Math.hypot(east, north) < 0.4) return null;
  const degrees = (Math.atan2(east, north) * 180) / Math.PI;
  return Math.round((degrees + 360) % 360) % 360;
}

function listen(event: Event) {
  const turn = event as unknown as Turn;
  const absolute = event.type === "deviceorientationabsolute" || Boolean((event as DeviceOrientationEvent).absolute);
  const heading = headingOf({ alpha: turn.alpha, beta: turn.beta, gamma: turn.gamma, absolute, webkitCompassHeading: turn.webkitCompassHeading });
  if (heading !== null) latest = { heading, at: Date.now() };
}

/** Starts reading the compass (once), asking for it where the phone asks first (an iPhone): call it from a press. */
export async function startHeading(): Promise<void> {
  if (started || typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return;
  started = true;
  const asking = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
  if (typeof asking === "function") {
    const answer = await asking.call(DeviceOrientationEvent).catch(() => "denied");
    if (answer !== "granted") return;
  }
  // (Android: the reading tied to north; an iPhone: the ordinary one, which carries its own bearing)
  window.addEventListener("deviceorientationabsolute", listen);
  window.addEventListener("deviceorientation", listen);
}

/** The camera's bearing now, if the compass gave one in the last few seconds. */
export function headingNow(): number | null {
  return latest && Date.now() - latest.at <= FRESH_MS ? latest.heading : null;
}
