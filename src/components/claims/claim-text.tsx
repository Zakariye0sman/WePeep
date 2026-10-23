// A post's text with its claims drawn on it: each marked sentence is underlined in its badge's colour, carries the
// badge, and is a link to that claim's evidence and Breakdown further down the page.
import { StatusBadge, toneOf } from "@/components/claims/badge";
import { LinkedText } from "@/components/posts/linked-text";
import type { ClaimStatus } from "@/lib/claims/status";

type Marked = { id: string; startOffset: number; endOffset: number; status: string };

export function ClaimText({ body, claims }: { body: string; claims: readonly Marked[] }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const claim of [...claims].sort((a, b) => a.startOffset - b.startOffset)) {
    // (a claim whose place no longer fits the text is left unmarked rather than drawn on the wrong words)
    if (claim.startOffset < at || claim.endOffset > body.length || claim.endOffset <= claim.startOffset) continue;
    if (claim.startOffset > at) parts.push(<LinkedText key={`text-${at}`} text={body.slice(at, claim.startOffset)} addresses={false} mentions linkClassName="link" />);
    const status = claim.status as ClaimStatus;
    parts.push(
      <a key={claim.id} href={`#claim-${claim.id}`} className={`claim ${toneOf(status)}`}>
        {body.slice(claim.startOffset, claim.endOffset)}
        {" "}
        <StatusBadge status={status} />
      </a>,
    );
    at = claim.endOffset;
  }
  // (outside its claims, a mention of someone, "@name", leads to their profile)
  if (at < body.length) parts.push(<LinkedText key={`text-${at}`} text={body.slice(at)} addresses={false} mentions linkClassName="link" />);
  return <div className="prose-body">{parts}</div>;
}
