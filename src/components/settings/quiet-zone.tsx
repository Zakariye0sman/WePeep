"use client";

// Quiet hours are in the person's own time: their phone's time zone, sent with the form (lib/notifications/push.ts
// reads the hours in it).
import { useEffect, useState } from "react";

export function QuietZone({ saved, name = "quietZone" }: { saved: string | null; name?: string }) {
  const [zone, setZone] = useState(saved ?? "");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the phone's own time zone is known only in the browser
    setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || saved || "UTC");
  }, [saved]);
  return (
    <>
      <input type="hidden" name={name} value={zone} />
      {zone ? <span className="text-ink-soft">({zone.replace(/_/g, " ")})</span> : null}
    </>
  );
}
