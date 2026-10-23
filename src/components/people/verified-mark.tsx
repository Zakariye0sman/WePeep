// The check mark of a verified account (lib/accounts/verified.ts): beside a name, saying to screen readers (and on a pointer's
// hover) what Prosophic confirmed the account to be. The profile shows it in words.
export function VerifiedMark({ as, className = "h-4 w-4 text-brand" }: { as: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`ml-0.5 inline-block shrink-0 align-[-0.15em] ${className}`} role="img" aria-label={`Verified: ${as}`} data-verified>
      <title>{`Verified: ${as}`}</title>
      <path fill="currentColor" d="M12 2l2.4 1.8 3-.2.9 2.9 2.5 1.7-1 2.8 1 2.8-2.5 1.7-.9 2.9-3-.2L12 22l-2.4-1.8-3 .2-.9-2.9-2.5-1.7 1-2.8-1-2.8 2.5-1.7.9-2.9 3 .2z" />
      <path d="M8 12.2l2.6 2.6L16.2 9" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
