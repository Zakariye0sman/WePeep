// The ring round a person's picture when they have stories up (the owner, 22 October 2026: "people with stories have
// a gradient green outline"): green, a gradient, when something in them is new to the one looking; grey when all of
// it has been seen. `state` null: no ring (the picture keeps its place). In the Inbox's row and on a profile.
export function StoryRing({ state, children }: { state: "new" | "seen" | null; children: React.ReactNode }) {
  if (!state) return <span className="block rounded-full p-[3px]">{children}</span>;
  return (
    <span className={`block rounded-full p-[3px] ${state === "new" ? "story-ring" : "bg-rule-strong"}`}>
      <span className="block rounded-full bg-paper p-[2px]">{children}</span>
    </span>
  );
}
