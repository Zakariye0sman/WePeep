// What happens whenever something about a claim changes (evidence or counter-evidence added, a vote on evidence):
// its badge and its post's visibility are brought up to date at once, and a fresh analysis is queued for the evidence
// as it now stands. The same evidence is never queued twice.
import { refreshClaimAndPost } from "@/lib/claims/refresh";
import { enqueue } from "@/lib/jobs/queue";

export const FACTCHECK_JOB = "factcheck.claim";

export async function claimChanged(claimId: string): Promise<{ postId: string; status: string } | null> {
  const refreshed = await refreshClaimAndPost(claimId);
  if (!refreshed) return null;
  await enqueue(FACTCHECK_JOB, { claimId }, { dedupeKey: `${claimId}:${refreshed.hash}` });
  return { postId: refreshed.postId, status: refreshed.status };
}
