// Quiet hours (the owner's spec, 29 October 2026: "Quiet hours for notifications"): between two hours of the person's
// own day (Settings, Notifications; their phone's time zone), nothing is sent to their phones. What happened still waits
// in the app's notifications. An emergency contact's alert from the panic button always comes through
// (lib/notifications/push.ts).

export type QuietHours = { quietFrom: number | null; quietTo: number | null; quietZone: string | null };

/** The hour (0 to 23) it is now in a time zone (UTC when the zone is not known). */
export function hourIn(zone: string | null, now = new Date()): number {
  try {
    const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: zone || "UTC" }).format(now));
    return Number.isInteger(hour) ? hour % 24 : now.getUTCHours();
  } catch {
    return now.getUTCHours();
  }
}

/** Whether it is quiet hours for them now: from `quietFrom` up to (not including) `quietTo`, over midnight too. */
export function inQuietHours(hours: QuietHours, now = new Date()): boolean {
  if (hours.quietFrom === null || hours.quietTo === null || hours.quietFrom === hours.quietTo) return false;
  const hour = hourIn(hours.quietZone, now);
  return hours.quietFrom < hours.quietTo ? hour >= hours.quietFrom && hour < hours.quietTo : hour >= hours.quietFrom || hour < hours.quietTo;
}
