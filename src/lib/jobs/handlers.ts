// What each kind of queued job does.
import { FACTCHECK_JOB } from "@/lib/claims/changed";
import { factCheckClaim, type FactCheckOptions } from "@/lib/factcheck/pipeline";
import type { JobHandlers } from "@/lib/jobs/queue";
import { BLUR_JOB } from "@/lib/media/blur-video";
import { blurQueuedVideo } from "@/lib/media/upload";
import { nameTheSpot, SPOT_JOB } from "@/lib/places/spot";

export function jobHandlers(options: { factCheck?: FactCheckOptions } = {}): JobHandlers {
  return {
    [FACTCHECK_JOB]: async (payload) => {
      const claimId = typeof payload.claimId === "string" ? payload.claimId : "";
      if (!claimId) throw new Error("a fact-check job needs a claim");
      await factCheckClaim(claimId, options.factCheck);
    },
    [BLUR_JOB]: async (payload) => {
      if (typeof payload.mediaId !== "string") throw new Error("a blur job needs a video");
      await blurQueuedVideo(payload.mediaId, payload.boxes);
    },
    [SPOT_JOB]: async (payload) => {
      if (typeof payload.postId !== "string") throw new Error("naming a spot needs a post");
      await nameTheSpot(payload.postId);
    },
  };
}
