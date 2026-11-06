// An appeal's mark beside a post's label (lib/posts/appeal-words.ts): "Lost pet", "Pet found" or "Missing person" while
// it is open, and what became of it once its author closed it. In the label's colours: amber while looking, green once
// it is over, and a missing person in red, as it is the most pressing.
import { APPEAL_CLOSED_WORDS, APPEAL_WORDS, type PostAppeal } from "@/lib/posts/appeal-words";

export function AppealMark({ appeal, closedAt }: { appeal: PostAppeal | null; closedAt: Date | null }) {
  if (!appeal) return null;
  const tone = closedAt ? "label-verified" : appeal === "MISSING_PERSON" ? "label-false" : "label-unverified";
  return (
    <span className={`badge ${tone}`} data-appeal={appeal.toLowerCase()}>
      {closedAt ? APPEAL_CLOSED_WORDS[appeal] : APPEAL_WORDS[appeal]}
    </span>
  );
}
