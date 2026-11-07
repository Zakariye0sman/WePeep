"use client";

// Choices kept on this device (Settings, "Appearance"; the owner's list, 15 October 2026: "text size ... autoplay
// or data saver"): how large the words are (everything on the page is measured from them, so it all grows), captions,
// and the camera's tips; they apply at once. Using less data (LessDataToggle) and whether videos play by themselves
// (AutoplayToggle, components/feed/autoplay.ts) are under Wellbeing, with Calm mode, which stops them too (the owner,
// 5 November 2026: "Group them under one 'Wellbeing' section"; the autoplay switch joined them on 7 November).
import { useT } from "@/components/shell/language";
import { useEffect, useState } from "react";

import { autoplayChosen, savingData } from "@/components/feed/autoplay";
import { setCaptions, useCaptions } from "@/components/media/captions";
import { lowDataChosen, setLowData } from "@/components/feed/low-data";
import { AUTOPLAY_KEY, CAMERA_TIPS_KEY, TEXT_SIZE_KEY, TEXT_SIZES, type TextSize } from "@/lib/site";

const SIZE_LABEL: Record<TextSize, string> = { small: "Small", usual: "Usual", large: "Large", larger: "Larger" };

function keep(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}

export function DeviceSettings() {
  const t = useT();
  const captions = useCaptions();
  const [size, setSize] = useState<TextSize>("usual");
  const [tips, setTips] = useState(true);
  useEffect(() => {
    try {
      const kept = localStorage.getItem(TEXT_SIZE_KEY) as TextSize | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the choices live outside React (in the browser's storage): read once after mounting
      if (kept && kept in TEXT_SIZES) setSize(kept);
      setTips(localStorage.getItem(CAMERA_TIPS_KEY) !== "off");
    } catch {
      /* nothing kept */
    }
  }, []);

  return (
    <>
      <label className="mt-3 flex items-center justify-between gap-3">
        <span>{t("Text size")}</span>
        <select
          className="field w-auto py-1"
          value={size}
          onChange={(event) => {
            const next = event.target.value as TextSize;
            setSize(next);
            keep(TEXT_SIZE_KEY, next === "usual" ? null : next);
            document.documentElement.style.fontSize = next === "usual" ? "" : `${TEXT_SIZES[next] * 100}%`;
          }}
        >
          {(Object.keys(TEXT_SIZES) as TextSize[]).map((one) => (
            <option key={one} value={one}>{t(SIZE_LABEL[one])}</option>
          ))}
        </select>
      </label>
      <label className="mt-3 flex items-center justify-between gap-3">
        <span>{t("Show the captions and labels reporters put on their videos")}</span>
        <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--brand)]" checked={captions} onChange={(event) => setCaptions(event.target.checked)} />
      </label>
      <label className="mt-3 flex items-center justify-between gap-3">
        <span>{t("Tips while recording (“Say where and when you are”)")}</span>
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-[var(--brand)]"
          checked={tips}
          onChange={(event) => {
            setTips(event.target.checked);
            keep(CAMERA_TIPS_KEY, event.target.checked ? null : "off");
          }}
        />
      </label>
    </>
  );
}

/**
 * Whether videos play by themselves (components/feed/autoplay.ts): under Wellbeing, beside Calm mode and less data, which
 * stop them too. Never for a teen's account, whose videos never play by themselves.
 */
export function AutoplayToggle() {
  const t = useT();
  const [autoplay, setAutoplay] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the choice lives outside React (in the browser's storage): read once after mounting
    setAutoplay(autoplayChosen());
    setSaving(savingData());
  }, []);
  return (
    <label className="mt-3 flex items-center justify-between gap-3" data-not-for-teens>
      <span>
        {t("Play videos by themselves")}
        {saving ? <span className="block text-sm text-ink-soft">{t("Off while your phone saves data.")}</span> : null}
      </span>
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0 accent-[var(--brand)]"
        checked={autoplay}
        onChange={(event) => {
          setAutoplay(event.target.checked);
          keep(AUTOPLAY_KEY, event.target.checked ? null : "off");
        }}
      />
    </label>
  );
}

/** Using less data (components/feed/low-data.ts): smaller pictures in the feeds, and no video playing by itself. */
export function LessDataToggle() {
  const t = useT();
  const [low, setLow] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the choice lives outside React (in the browser's storage): read once after mounting
    setLow(lowDataChosen());
  }, []);
  return (
    <label className="mt-3 flex items-center justify-between gap-3">
      <span>{t("Use less data")} <span className="block text-sm text-ink-soft">{t("Smaller pictures in the feeds, and no video plays by itself.")}</span></span>
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0 accent-[var(--brand)]"
        checked={low}
        onChange={(event) => {
          setLow(event.target.checked);
          setLowData(event.target.checked);
        }}
      />
    </label>
  );
}
