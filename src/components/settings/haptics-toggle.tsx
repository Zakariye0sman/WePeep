"use client";

// The switch for taps felt in the hand (components/shell/haptics.ts), in Settings, "Appearance". Kept on this device only.
// Shown only where the phone can be made to tap (an iPhone cannot: there is nothing to switch there).
import { useT } from "@/components/shell/language";
import { useState, useSyncExternalStore } from "react";

import { buzz, canBuzz, hapticsOn } from "@/components/shell/haptics";
import { HAPTICS_KEY } from "@/lib/site";

const never = () => () => {};

export function HapticsToggle() {
  const t = useT();
  const can = useSyncExternalStore(never, canBuzz, () => false);
  const [on, setOn] = useState(() => (typeof window === "undefined" ? true : hapticsOn()));
  if (!can) return null;
  return (
    <label className="mt-3 flex items-center justify-between gap-3">
      <span>{t("Vibrate on taps")}</span>
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0 accent-[var(--brand)]"
        checked={on}
        onChange={(event) => {
          const next = event.target.checked;
          try {
            localStorage.setItem(HAPTICS_KEY, next ? "on" : "off");
          } catch {
            /* private mode: the choice lasts for this page only */
          }
          setOn(next);
          if (next) buzz("tap");
        }}
      />
    </label>
  );
}
