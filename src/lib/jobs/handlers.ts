// What each kind of queued job does.
import { FACTCHECK_JOB } from "@/lib/claims/changed";
import { factCheckClaim, type FactCheckOptions } from "@/lib/factcheck/pipeline";
import type { JobHandlers } from "@/lib/jobs/queue";
import { BLUR_JOB } from "@/lib/media/blur-video";
import { EVENT_REMINDER_JOB, remindEvent } from "@/lib/posts/events";
import { editQueuedVideo } from "@/lib/media/upload";
import { CHECK_IN_JOB, missedCheckIn } from "@/lib/safety/check-in";
import { lookForCopies } from "@/lib/media/near-copies";
import { NEAR_COPY_JOB } from "@/lib/media/originals";
import { nameTheSpot, SPOT_JOB } from "@/lib/places/spot";
import { checkTheSpot, SPOT_CHECK_JOB } from "@/lib/places/protect";
import { NEARBY_JOB, tellNearby } from "@/lib/notifications/nearby";
import { SEARCH_JOB, tellSearches } from "@/lib/search/saved";
import { FOLLOWED_JOB, ringBells } from "@/lib/notifications/followed";
import { deliverMessage, deliverNotification } from "@/lib/notifications/push";
import { PUSH_MESSAGE_JOB, PUSH_NOTIFICATION_JOB } from "@/lib/notifications/push-jobs";
import { LANGUAGE_JOB, tellLanguage } from "@/lib/posts/translation";
import { CAPTIONS_JOB, makeCaptions } from "@/lib/media/auto-captions";
import { publishScheduled, SCHEDULED_JOB } from "@/lib/posts/scheduled";

export function jobHandlers(options: { factCheck?: FactCheckOptions } = {}): JobHandlers {
  return {
    [FACTCHECK_JOB]: async (payload) => {
      const claimId = typeof payload.claimId === "string" ? payload.claimId : "";
      if (!claimId) throw new Error("a fact-check job needs a claim");
      await factCheckClaim(claimId, options.factCheck);
    },
    [BLUR_JOB]: async (payload) => {
      if (typeof payload.mediaId !== "string") throw new Error("a blur job needs a video");
      await editQueuedVideo(payload.mediaId, payload);
    },
    [NEAR_COPY_JOB]: async (payload) => {
      if (typeof payload.postId !== "string") throw new Error("a near copy job needs its post");
      await lookForCopies(payload.postId);
    },
    [CHECK_IN_JOB]: async (payload) => {
      if (typeof payload.checkInId !== "string") throw new Error("a check-in job needs its timer");
      await missedCheckIn(payload.checkInId);
    },
    [SPOT_JOB]: async (payload) => {
      if (typeof payload.postId !== "string") throw new Error("naming a spot needs a post");
      await nameTheSpot(payload.postId);
    },
    [SPOT_CHECK_JOB]: async (payload) => {
      if (typeof payload.postId !== "string") throw new Error("checking a spot needs a post");
      await checkTheSpot(payload.postId);
    },
    [EVENT_REMINDER_JOB]: async (payload) => {
      if (typeof payload.eventId !== "string") throw new Error("a reminder needs its event");
      await remindEvent(payload.eventId);
    },
    [SCHEDULED_JOB]: async (payload) => {
      if (typeof payload.scheduledId !== "string") throw new Error("publishing a scheduled post needs the post");
      await publishScheduled(payload.scheduledId);
    },
    [CAPTIONS_JOB]: async (payload) => {
      if (typeof payload.postId !== "string") throw new Error("making captions needs a post");
      await makeCaptions(payload.postId);
    },
    [LANGUAGE_JOB]: async (payload) => {
      if (typeof payload.postId !== "string") throw new Error("telling a language needs a post");
      await tellLanguage(payload.postId);
    },
    [NEARBY_JOB]: async (payload) => {
      if (typeof payload.postId !== "string") throw new Error("telling a place needs a post");
      await tellNearby(payload.postId);
    },
    [SEARCH_JOB]: async (payload) => {
      if (typeof payload.postId !== "string") throw new Error("telling saved searches needs a post");
      await tellSearches(payload.postId);
    },
    [FOLLOWED_JOB]: async (payload) => {
      if (typeof payload.postId !== "string") throw new Error("ringing bells needs a post");
      await ringBells(payload.postId);
    },
    [PUSH_NOTIFICATION_JOB]: async (payload) => {
      if (typeof payload.notificationId !== "string") throw new Error("a phone notification needs what it is about");
      await deliverNotification(payload.notificationId);
    },
    [PUSH_MESSAGE_JOB]: async (payload) => {
      const { userId, senderId, conversationId, request } = payload as Record<string, unknown>;
      if (typeof userId !== "string" || typeof senderId !== "string" || typeof conversationId !== "string") throw new Error("a phone notification of a message needs who and where");
      await deliverMessage({ userId, senderId, conversationId, request: request === true });
    },
  };
}
