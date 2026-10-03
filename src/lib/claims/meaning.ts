// What each badge means, in one sentence: shown on How it works and while someone is setting up.
import type { ClaimStatus } from "@/lib/claims/status";

export const BADGE_MEANINGS: { status: ClaimStatus; when: string }[] = [
  { status: "UNSUPPORTED", when: "Nothing is attached, or what is attached does not show what the claim says." },
  { status: "SUPPORTED", when: "One source supports it. No independent source confirms it yet." },
  { status: "CORROBORATED", when: "At least two independent sources support it, and none contradicts it." },
  { status: "DISPUTED", when: "There is evidence for it and evidence against it, or one source against it and none for." },
  { status: "CONTRADICTED", when: "Two or more independent sources contradict it and none supports it, or the analysis found the evidence shows it is wrong." },
];
