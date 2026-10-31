"use client";

// When a check-in is due (lib/safety/check-in.ts), by this phone's own clock: someone out reporting should not have to
// work it out from UTC, when getting it wrong tells their emergency contacts. UTC only until the page is running.
import { useSyncExternalStore } from "react";

const nothingChanges = () => () => {};

export function CheckInTime({ at }: { at: string }) {
  const due = new Date(at);
  const local = useSyncExternalStore(nothingChanges, () => due.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), () => `${due.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`);
  return <strong>{local}</strong>;
}
