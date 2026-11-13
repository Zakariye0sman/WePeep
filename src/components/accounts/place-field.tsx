"use client";

// Choosing your place: type a town, city or neighbourhood (filled in as it is typed: components/places/place-input.tsx),
// or let the device fill it in. Its position goes to our server rounded to about a kilometre, is turned into a town's name there, and is
// not kept (nearestPlaceAction). The person sees the name and can change it before saving.
import { aboutAKilometre, PlaceInput } from "@/components/places/place-input";
import { useState } from "react";

import { nearestPlaceAction } from "@/app/actions";

export function PlaceField({ id, name = "place", label, places, defaultValue = "", hint }: { id: string; name?: string; label: string; places: string[]; defaultValue?: string; hint?: string }) {
  const [value, setValue] = useState(defaultValue);
  const [status, setStatus] = useState<{ kind: "busy" | "found" | "problem"; text: string } | null>(null);

  function locate() {
    if (!("geolocation" in navigator)) return setStatus({ kind: "problem", text: "This device cannot give its location. Type your place instead." });
    setStatus({ kind: "busy", text: "Finding your town…" });
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const rough = aboutAKilometre({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        const found = await nearestPlaceAction(rough.latitude, rough.longitude).catch(() => ({ error: "Your town could not be found just now. Type your place instead." }) as { name?: string; error?: string });
        if (found.name) {
          setValue(found.name);
          setStatus({ kind: "found", text: `Found ${found.name}. Change it if that is not right, or name your neighbourhood instead.` });
        } else {
          setStatus({ kind: "problem", text: found.error ?? "Your town could not be found just now. Type your place instead." });
        }
      },
      () => setStatus({ kind: "problem", text: "Your location was not shared, so nothing was sent. Type your place instead." }),
      { enableHighAccuracy: false, maximumAge: 10 * 60 * 1000, timeout: 15_000 },
    );
  }

  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <PlaceInput id={id} name={name} value={value} onChange={setValue} fallback={places} describedBy={`${id}-hint`} />
      <button type="button" className="button button-small mt-2" onClick={locate} disabled={status?.kind === "busy"}>
        {status?.kind === "busy" ? "Finding your town…" : "Use my current location"}
      </button>
      <p role="status" className={`mt-1 text-sm ${status?.kind === "problem" ? "error" : "text-ink-soft"}`}>
        {status && status.kind !== "busy" ? status.text : ""}
      </p>
      <p id={`${id}-hint`} className="hint mt-1">
        {hint ?? "Only the name of the place is kept, never where you are. If you use your location, it is rounded to about a kilometre to find the town and then forgotten."}
      </p>
    </div>
  );
}
