// Things that are deleted on a schedule, so that the Privacy Policy's "how long we keep it" is what actually happens:
//   - sign-in sessions that have expired;
//   - sign-in links that have expired (a used one is deleted when it is used);
//   - files someone uploaded but never posted, cited, sent, or made their profile picture or cover;
//   - the records of background jobs that finished a while ago;
//   - feedback that was dealt with a while ago, and any feedback after a year;
//   - messages whose time is up, in conversations with disappearing messages on;
//   - tips sent to news outlets, after TIP_DAYS (lib/accounts/tips.ts);
// Run by the background worker about once an hour (lib/jobs/loop.ts).
import { db } from "@/lib/db";
import { sendBriefings } from "@/lib/posts/briefing";
import { sendRecaps } from "@/lib/accounts/recap";
import { tidyTeens } from "@/lib/accounts/teens";
import { fingerprintDue } from "@/lib/media/near-copies";
import { discardOldParts } from "@/lib/media/parts";
import { queueUntoldLanguages } from "@/lib/posts/translation";
import { forgetOldFeedback } from "@/lib/site/feedback";
import { forgetOldTips } from "@/lib/accounts/tips";
import { sweepDisappearedMessages } from "@/lib/messages";
import { getStorage } from "@/lib/storage";
import { queueUnnamedSpots } from "@/lib/places/spot";
import { queueUncheckedSpots } from "@/lib/places/protect";
import { reportingAnniversaries } from "@/lib/posts/milestones";

/** A file uploaded but not posted, or cited as evidence, within this long is deleted. */
export const UNPOSTED_UPLOAD_HOURS = 24;
const FINISHED_JOBS_KEPT_DAYS = 7;
/** A notification that has been seen is deleted after this long. */
export const READ_NOTIFICATIONS_KEPT_DAYS = 90;

export async function housekeeping(now = new Date()): Promise<{ sessions: number; links: number; uploads: number; jobs: number; feedback: number; disappeared: number }> {
  const sessions = await db.session.deleteMany({ where: { expires: { lt: now } } });
  const links = await db.verificationToken.deleteMany({ where: { expires: { lt: now } } });
  await db.passkeyChallenge.deleteMany({ where: { expires: { lt: now } } });
  await discardOldParts(now);   // (large files that never finished arriving: lib/media/parts.ts)
  await tidyTeens(now);         // (turning 17, accounts no parent agreed for, old minutes: lib/accounts/teens.ts)
  // (a report at an outlet's desk keeps its files until an editor decides: lib/accounts/teams.ts)
  const atTheDesk = (await db.teamSubmission.findMany({ where: { status: "WAITING" }, select: { mediaIds: true } })).flatMap((one) => one.mediaIds);
  const stale = await db.mediaAsset.findMany({
    where: { id: { notIn: atTheDesk }, postId: null, avatarOf: { is: null }, coverOf: { is: null }, scheduledIn: { is: null }, evidence: { none: {} }, counterEvidence: { none: {} }, messages: { none: {} }, createdAt: { lt: new Date(now.getTime() - UNPOSTED_UPLOAD_HOURS * 3_600_000) } },
    select: { id: true, storageKey: true },
    take: 200,
  });
  for (const file of stale) {
    await getStorage().delete(file.storageKey);
    await db.mediaAsset.delete({ where: { id: file.id } });
  }

  await db.notification.deleteMany({ where: { readAt: { lt: new Date(now.getTime() - READ_NOTIFICATIONS_KEPT_DAYS * 86_400_000) } } });
  const jobs = await db.job.deleteMany({ where: { status: { in: ["DONE", "FAILED"] }, finishedAt: { lt: new Date(now.getTime() - FINISHED_JOBS_KEPT_DAYS * 86_400_000) } } });
  const feedback = await forgetOldFeedback(now);
  const disappeared = await sweepDisappearedMessages(now);
  await forgetOldTips(now);
  await queueUnnamedSpots();   // (exact positions not yet put into words, a few an hour)
  await queueUncheckedSpots();   // (exact positions not yet checked for safety, lib/places/protect.ts: a few an hour)
  await reportingAnniversaries(now);   // (a year of reporting, celebrated: lib/posts/milestones.ts)
  await queueUntoldLanguages();   // (posts whose language is not yet told, a few an hour)
  await sendBriefings(now);   // (those whose hour it is: lib/posts/briefing.ts)
  await sendRecaps(now);   // (a week's reporting, once a week: lib/accounts/recap.ts)
  await fingerprintDue();   // (footage not yet looked at for copies: lib/media/near-copies.ts)
  return { sessions: sessions.count, links: links.count, uploads: stale.length, jobs: jobs.count, feedback, disappeared };
}
