"use client";

// Less data, by itself, on a slow connection (the owner, 7 November 2026): the phone says how fast its connection is
// (navigator.connection, where it does: Chrome and Android), and on a slow one the feeds use less data as if it had been
// chosen (components/feed/low-data.ts, autoplay.ts), with this line saying so. Nothing is changed in Settings: on a
// faster connection it is as it was.
import { useSyncExternalStore } from "react";

import { slowConnection, subscribeConnection } from "@/components/feed/autoplay";
import { lowDataChosen } from "@/components/feed/low-data";
import { useT } from "@/components/shell/language";

export function SlowNote() {
  const t = useT();
  const slow = useSyncExternalStore(subscribeConnection, () => slowConnection() && !lowDataChosen(), () => false);
  if (!slow) return null;
  return (
    <p role="status" className="hint mt-2" data-slow-note>
      {t("Your connection is slow, so WePeop is using less data: smaller pictures, and videos wait for a tap.")}
    </p>
  );
}
