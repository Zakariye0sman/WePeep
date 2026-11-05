"use client";

// Every angle of an event, on its page (one page since 5 November 2026: fewer screens): folded until it is opened, and
// only then made, so that no video loads or plays for someone who never opens it (components/events/angle-viewer.tsx).
import { useState } from "react";

import { AngleViewer, type Angle } from "@/components/events/angle-viewer";

export function AnglesFold({ angles }: { angles: Angle[] }) {
  const [open, setOpen] = useState(false);
  return (
    <details id="angles" className="mt-4 scroll-mt-20" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="button cursor-pointer list-none">
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="13" height="12" rx="2" /><path d="m16 10 5-3v10l-5-3" /></svg>
        Watch the {angles.length} angles together
      </summary>
      <p className="hint mt-2">Every video of it, on one clock: swipe to another angle and it opens at the same moment.</p>
      {open ? <div className="mt-3"><AngleViewer angles={angles} /></div> : null}
    </details>
  );
}
