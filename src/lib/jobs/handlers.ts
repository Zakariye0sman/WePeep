// What each kind of queued job does.
import { FACTCHECK_JOB } from "@/lib/claims/changed";
import { factCheckClaim, type FactCheckOptions } from "@/lib/factcheck/pipeline";
import type { JobHandlers } from "@/lib/jobs/queue";

export function jobHandlers(options: { factCheck?: FactCheckOptions } = {}): JobHandlers {
  return {
    [FACTCHECK_JOB]: async (payload) => {
      const claimId = typeof payload.claimId === "string" ? payload.claimId : "";
      if (!claimId) throw new Error("a fact-check job needs a claim");
      await factCheckClaim(claimId, options.factCheck);
    },
  };
}
