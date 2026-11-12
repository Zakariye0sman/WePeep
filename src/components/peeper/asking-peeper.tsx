// Peeper beside what WePeep asks to use (the owner, 12 November 2026: "Permission prompts: Peeper looks at a little camera
// or location pin while explaining why WePeep needs access"): Peeper, looking up and across at the thing's sign, beside
// the words that say why. A picture only: the words are the explanation's own.
import { Peeper } from "@/components/peeper/peeper";

const SIGNS = {
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  place: <><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2" /></>,
  bell: <path d="M6 10a6 6 0 0 1 12 0c0 4 1.5 5.5 2 6.5H4c.5-1 2-2.5 2-6.5zM10 19.5a2 2 0 0 0 4 0" />,
} as const;

export function AskingPeeper({ asks, className = "" }: { asks: keyof typeof SIGNS; className?: string }) {
  return (
    <span className={`inline-flex items-end gap-1 ${className}`} aria-hidden="true" data-asking-peeper={asks}>
      <Peeper size={64} />
      <span className="mb-2 grid h-8 w-8 place-items-center rounded-full border border-rule bg-paper text-ink">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{SIGNS[asks]}</svg>
      </span>
    </span>
  );
}
