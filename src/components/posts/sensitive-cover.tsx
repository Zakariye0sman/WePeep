"use client";

// Pictures and videos that show injury, violence or death (Post.sensitive: said by the author or a moderator; the
// owner's list, 15 October 2026: "blurring sensitive content"), covered until the reader chooses to see them: blurred,
// with what they show and "Show". Someone who switched it off (Settings, "Privacy": User.coverSensitive) sees them as
// they are; someone not signed in always has them covered. A covered video does not play by itself
// (components/feed/feed-videos.tsx looks for [data-covered]).
import { useT } from "@/components/shell/language";
import { useState } from "react";

import { useCalm } from "@/components/settings/calm";
import { useViewer } from "@/components/shell/signed-in";

export function SensitiveCover({ sensitive, children, className = "" }: { sensitive: boolean; children: React.ReactNode; className?: string }) {
  const t = useT();
  const viewer = useViewer();
  // (in Calm mode they stay covered, whatever Settings say: components/settings/calm.tsx)
  const calm = useCalm();
  const [shown, setShown] = useState(false);
  if (!sensitive || shown || (viewer?.coverSensitive === false && !calm)) return <>{children}</>;
  return (
    <div className={`relative overflow-hidden rounded-lg ${className}`} data-covered>
      <div className="pointer-events-none select-none blur-2xl" aria-hidden="true">
        {children}
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/55 p-4 text-center text-white">
        <p className="font-semibold">{t("Graphic content")}</p>
        <p className="text-sm text-white/85">{t("It shows injury, violence or death, and may be upsetting.")}</p>
        {/* (on a teen's account it stays covered: lib/accounts/teens.ts) */}
        <button type="button" className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black" onClick={() => setShown(true)} data-not-for-teens>
          {t("Tap to view")}
        </button>
      </div>
    </div>
  );
}
