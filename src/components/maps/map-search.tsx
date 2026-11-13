"use client";

// Searching the Discover map for a place, as Snap Map has it (the owner, 7 November 2026), with the place autofill
// (components/places/place-input.tsx; the owner, 13 November 2026: "it should already know"): before anything is typed,
// where the phone is now, their own place and the places near it; as they type, the places on WePeep and the country's
// cities and towns the letters begin, the nearest first. One chosen, the map goes there, or, for a place with no spot on
// the map yet, its page opens.
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PlaceInput } from "@/components/places/place-input";
import { SearchIcon } from "@/components/search/search-field";
import { useT } from "@/components/shell/language";

export function MapSearch({ onPlace }: { onPlace: (place: { latitude: number; longitude: number }) => void }) {
  const t = useT();
  const router = useRouter();
  const [typed, setTyped] = useState("");
  return (
    <div className="relative w-72 max-w-full" data-map-search data-online-only="Searching the map needs a connection.">
      <SearchIcon />
      <PlaceInput
        id="map-search"
        value={typed}
        onChange={setTyped}
        onPick={(place) => {
          if (place.latitude !== null && place.longitude !== null) onPlace({ latitude: place.latitude, longitude: place.longitude });
          else if (place.slug) router.push(`/discover/${place.slug}`);
        }}
        placeholder={t("Search the map")}
        label={t("Search the map for a place")}
        className="field field-search bg-paper shadow-md"
      />
    </div>
  );
}
