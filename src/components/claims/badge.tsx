// The badge on a claim. Five statuses (and, on an analysis, "Insufficient evidence"). Each has its own colour, its own
// shape and its own words, so none is told apart by colour alone.
import { serverT } from "@/lib/site/i18n-server";
import { STATUS_LABEL, type ClaimStatus, type FactCheckRating } from "@/lib/claims/status";

const SHAPE: Record<FactCheckRating, React.ReactNode> = {
  // an empty ring: nothing behind it
  UNSUPPORTED: <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />,
  // a half-filled ring: one source
  SUPPORTED: (
    <>
      <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8 2.5a5.5 5.5 0 0 0 0 11z" fill="currentColor" />
    </>
  ),
  // a tick in a filled disc: independently confirmed
  CORROBORATED: (
    <>
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path d="M4.6 8.2l2.3 2.3 4.5-4.8" fill="none" stroke="var(--badge-bg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  // two arrows pulling apart: evidence both ways
  DISPUTED: <path d="M2 5.5h9M8.5 2.5l3 3-3 3M14 10.5H5M7.5 7.5l-3 3 3 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
  // a cross: the evidence says otherwise
  CONTRADICTED: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />,
  // a question mark: not enough to say
  INSUFFICIENT_EVIDENCE: (
    <>
      <path d="M5.5 6a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="8" cy="13" r="1.2" fill="currentColor" />
    </>
  ),
};

export const RATING_LABEL: Record<FactCheckRating, string> = { ...STATUS_LABEL, INSUFFICIENT_EVIDENCE: "Insufficient evidence" };

const TONE: Record<FactCheckRating, string> = {
  UNSUPPORTED: "badge-unsupported",
  SUPPORTED: "badge-supported",
  CORROBORATED: "badge-corroborated",
  DISPUTED: "badge-disputed",
  CONTRADICTED: "badge-contradicted",
  INSUFFICIENT_EVIDENCE: "badge-unsupported",
};

export function toneOf(status: FactCheckRating): string {
  return TONE[status];
}

export function StatusIcon({ status, className = "h-3.5 w-3.5" }: { status: FactCheckRating; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`${className} shrink-0`} aria-hidden="true">
      {SHAPE[status]}
    </svg>
  );
}

export async function StatusBadge({ status, count, className = "" }: { status: ClaimStatus | FactCheckRating; count?: number; className?: string }) {
  const t = await serverT();
  return (
    <span className={`badge ${TONE[status]} ${className}`}>
      <StatusIcon status={status} />
      {count !== undefined ? `${count} ` : ""}
      {count !== undefined ? t(RATING_LABEL[status]).toLowerCase() : t(RATING_LABEL[status])}
    </span>
  );
}

const ORDER: ClaimStatus[] = ["CORROBORATED", "SUPPORTED", "DISPUTED", "CONTRADICTED", "UNSUPPORTED"];

/** A post's claims at a glance: how many carry each badge. */
export async function ClaimSummary({ claims }: { claims: readonly { status: string }[] }) {
  const t = await serverT();
  if (claims.length === 0) return <span className="hint">{t("No claims marked")}</span>;
  const counts = new Map<string, number>();
  for (const claim of claims) counts.set(claim.status, (counts.get(claim.status) ?? 0) + 1);
  return (
    <span className="flex flex-wrap gap-1.5">
      {ORDER.filter((status) => counts.has(status)).map((status) => (
        <StatusBadge key={status} status={status} count={counts.get(status)} />
      ))}
    </span>
  );
}
