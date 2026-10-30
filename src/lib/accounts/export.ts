// A copy of everything Prosophic holds about a person, for that person (Settings, "Download your data"): their
// account and choices, what they posted, the evidence they attached, the messages THEY sent, whom they follow and
// have blocked, what they liked and reposted, the flags they raised and the feedback they sent, and the list of their
// uploaded files with the address of each.
//
// Only what is theirs. Other people's posts, and the messages other people sent them, are those people's: a
// conversation is named by who was in it and carries only the asker's own side.
import { db } from "@/lib/db";

export const EXPORT_FORMAT = 1;

const iso = (date: Date | null | undefined) => (date ? date.toISOString() : null);
const handle = (person: { username: string | null } | null | undefined) => (person?.username ? `@${person.username}` : null);

export async function exportData(userId: string, site: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      email: true, username: true, displayName: true, bio: true, role: true, createdAt: true, termsVersion: true, termsAcceptedAt: true,
      messagesFrom: true, showPlace: true, searchable: true, repliesFrom: true, mentionsFrom: true, readReceipts: true, showActive: true, mutedNotifications: true, lastActiveAt: true,
      homeLocation: { select: { name: true } },
      avatarId: true,
      coverId: true,
      website: true,
      verifiedAs: true,
      verifierAs: true,
      officialAs: true,
      reporterType: true,
      nearbyAlerts: true,
      nearbyRadiusKm: true,
      coverageAlerts: true,
      pinnedPostId: true,
      showFollows: true,
      accounts: { select: { provider: true, createdAt: true } },
      // (safety and source protection: lib/safety)
      anonymousByDefault: true, placeDelayMinutes: true, panicHide: true, panicTell: true, panicSignOut: true, limitsUntil: true, approveComments: true, hiddenCommentWords: true, hideUnverified: true, defaultFeed: true, quietFrom: true, quietTo: true, quietZone: true,
      emergencyContacts: { orderBy: { createdAt: "asc" }, select: { createdAt: true, contact: { select: { username: true } } } },
      restricting: { orderBy: { createdAt: "asc" }, select: { createdAt: true, restricted: { select: { username: true } } } },
    },
  });
  if (!user) return null;
  const [saves, mutes, mutedWords, pollAnswers, reactions, eventAnswers, scheduled, chatPollAnswers, stories, storyLikes] = await Promise.all([
    db.save.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { postId: true, folder: true, createdAt: true } }),
    db.mute.findMany({ where: { muterId: userId }, orderBy: { createdAt: "asc" }, select: { createdAt: true, muted: { select: { username: true } } } }),
    db.mutedWord.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { word: true, createdAt: true } }),
    db.pollVote.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { createdAt: true, option: { select: { text: true } }, poll: { select: { postId: true } } } }),
    db.messageReaction.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { emoji: true, createdAt: true, message: { select: { id: true, conversationId: true } } } }),
    db.eventAnswer.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { going: true, createdAt: true, event: { select: { postId: true } } } }),
    db.scheduledPost.findMany({ where: { authorId: userId }, orderBy: { publishAt: "asc" }, select: { post: true, publishAt: true, problem: true, createdAt: true } }),
    db.chatPollVote.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { createdAt: true, option: { select: { text: true } }, message: { select: { body: true, conversationId: true } } } }),
    // (stories are up for a day: those up now; and the likes given to stories still up)
    db.story.findMany({ where: { authorId: userId }, orderBy: { createdAt: "asc" }, select: { text: true, mediaId: true, duet: true, views: true, createdAt: true, expiresAt: true, _count: { select: { likes: true } } } }),
    db.storyLike.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { createdAt: true, story: { select: { author: { select: { username: true } } } } } }),
  ]);
  const [eventsFollowed, eventNotes, questions, answers, safeMarks, requests, offers] = await Promise.all([
    db.incidentFollow.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { incidentId: true, createdAt: true, seenAt: true } }),
    db.incidentNote.findMany({ where: { authorId: userId }, orderBy: { createdAt: "asc" }, select: { incidentId: true, kind: true, text: true, sourceUrl: true, createdAt: true, approvedAt: true, removedAt: true } }),
    db.incidentQuestion.findMany({ where: { askerId: userId }, orderBy: { createdAt: "asc" }, select: { incidentId: true, text: true, createdAt: true } }),
    db.incidentAnswer.findMany({ where: { authorId: userId }, orderBy: { createdAt: "asc" }, select: { text: true, createdAt: true, question: { select: { incidentId: true, text: true } } } }),
    db.safeCheck.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { incidentId: true, createdAt: true } }),
    db.coverageRequest.findMany({ where: { requesterId: userId }, orderBy: { createdAt: "asc" }, select: { incidentId: true, text: true, createdAt: true, closedAt: true } }),
    db.coverageClaim.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { createdAt: true, request: { select: { incidentId: true, text: true } } } }),
  ]);
  const [posts, evidence, counterEvidence, media, messages, follows, followers, blocks, votes, flags, feedback, notifications, appeals, decisions] = await Promise.all([
    db.post.findMany({
      where: { authorId: userId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, type: true, clip: true, headline: true, body: true, createdAt: true, eventAt: true, editedAt: true, removedAt: true, removalReason: true, parentId: true, stance: true, status: true,
        preciseLocationOptIn: true, preciseLatitude: true, preciseLongitude: true, preciseLabel: true,
        location: { select: { name: true } },
        claims: { orderBy: { position: "asc" }, select: { text: true, status: true } },
        links: { select: { url: true, title: true } },
        media: { select: { id: true } },
        revisions: { orderBy: { replacedAt: "asc" }, select: { headline: true, body: true, replacedAt: true, correction: true, note: true } },
      },
    }),
    db.evidence.findMany({ where: { submittedById: userId }, orderBy: { createdAt: "asc" }, select: { type: true, url: true, title: true, note: true, createdAt: true, mediaId: true, linkedPostId: true, claim: { select: { text: true, postId: true } } } }),
    db.counterEvidence.findMany({ where: { submittedById: userId }, orderBy: { createdAt: "asc" }, select: { type: true, url: true, title: true, explanation: true, createdAt: true, mediaId: true, linkedPostId: true, claim: { select: { text: true, postId: true } } } }),
    db.mediaAsset.findMany({ where: { uploaderId: userId }, orderBy: { createdAt: "asc" }, select: { id: true, kind: true, mimeType: true, bytes: true, altText: true, createdAt: true, capturedAt: true, postId: true, faceBlurApplied: true, capturedInApp: true, capturedDistance: true } }),
    db.message.findMany({
      where: { senderId: userId },
      orderBy: { createdAt: "asc" },
      select: { body: true, createdAt: true, sharedUrl: true, sharedTitle: true, sharedPostId: true, mediaId: true, removedAt: true, forwarded: true, latitude: true, longitude: true, placeLabel: true, pollOptions: { orderBy: { position: "asc" }, select: { text: true } }, conversation: { select: { id: true, isGroup: true, title: true, members: { where: { userId: { not: userId } }, select: { user: { select: { username: true } } } } } } },
    }),
    db.follow.findMany({ where: { followerId: userId }, orderBy: { createdAt: "asc" }, select: { createdAt: true, user: { select: { username: true } }, location: { select: { name: true } }, topic: { select: { name: true } } } }),
    db.follow.count({ where: { userId } }),
    db.block.findMany({ where: { blockerId: userId }, orderBy: { createdAt: "asc" }, select: { createdAt: true, blocked: { select: { username: true } } } }),
    db.vote.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { kind: true, postId: true, evidenceId: true, counterEvidenceId: true, distance: true, createdAt: true } }),
    db.flag.findMany({ where: { raisedById: userId }, orderBy: { createdAt: "asc" }, select: { kind: true, reason: true, status: true, resolution: true, createdAt: true, postId: true } }),
    db.feedback.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { kind: true, message: true, page: true, createdAt: true } }),
    db.notification.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { kind: true, detail: true, createdAt: true, readAt: true, postId: true, actor: { select: { username: true } } } }),
    db.appeal.findMany({ where: { authorId: userId }, orderBy: { createdAt: "asc" }, select: { postId: true, reason: true, status: true, decisionNote: true, createdAt: true, decidedAt: true } }),
    db.verification.findMany({ where: { verifierId: userId }, orderBy: { createdAt: "asc" }, select: { postId: true, kind: true, verdict: true, note: true, sources: true, createdAt: true, withdrawnAt: true } }),
  ]);
  const file = (id: string | null) => (id ? `${site}/media/${id}` : null);
  const page = (id: string | null) => (id ? `${site}/post/${id}` : null);

  return {
    about: {
      what: "A copy of what Prosophic holds about you.",
      format: EXPORT_FORMAT,
      madeAt: new Date().toISOString(),
      notIncluded: "Other people's posts, and the messages other people sent you, are theirs and are not in this copy. Your sign-in sessions are not listed. Files are named by their address: open each address while signed in to save the file.",
    },
    account: {
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      about: user.bio,
      place: user.homeLocation?.name ?? null,
      profilePicture: file(user.avatarId),
      cover: file(user.coverId),
      link: user.website,
      verifiedAs: user.verifiedAs,
      verifiesAs: user.verifierAs,
      officialAs: user.officialAs,
      reporterYouSayYouAre: user.reporterType,
      pinnedPost: page(user.pinnedPostId),
      role: user.role,
      joined: iso(user.createdAt),
      termsAgreed: user.termsVersion ? { version: user.termsVersion, at: iso(user.termsAcceptedAt) } : null,
      signsInWith: ["a link sent to your email address", ...user.accounts.map((account) => account.provider)],
      lastHere: iso(user.lastActiveAt),
    },
    choices: {
      whoMayMessageYou: user.messagesFrom,
      whoMayReplyToYourPosts: user.repliesFrom,
      whoMayMentionYou: user.mentionsFrom,
      placeShownOnProfile: user.showPlace,
      foundBySearch: user.searchable,
      othersSeeWhenYouHaveReadAMessage: user.readReceipts,
      othersSeeWhenYouWereLastHere: user.showActive,
      othersSeeWhoYouFollowAndWhoFollowsYou: user.showFollows,
      notificationsSwitchedOff: user.mutedNotifications ? user.mutedNotifications.split(",") : [],
      toldOfReportsFromYourPlace: user.nearbyAlerts,
      howFarAroundYourPlaceKm: user.nearbyRadiusKm,
      askedToCoverEventsNearYou: user.coverageAlerts,
      postAnonymouslyUnlessYouChooseOtherwise: user.anonymousByDefault,
      minutesBeforeYourPostsPlaceIsShown: user.placeDelayMinutes,
      panicButton: { hidesYourRecentPosts: user.panicHide, tellsYourEmergencyContacts: user.panicTell, signsYouOutEverywhere: user.panicSignOut },
      approveEveryCommentFirst: user.approveComments,
      wordsHeldInComments: user.hiddenCommentWords,
      limitsOnUntil: iso(user.limitsUntil),
      onlyCheckedReportsInYourFeeds: user.hideUnverified,
      homeOpensOn: user.defaultFeed,
      quietHours: user.quietFrom !== null && user.quietTo !== null ? { from: user.quietFrom, to: user.quietTo, timeZone: user.quietZone } : null,
    },
    emergencyContacts: user.emergencyContacts.map((one) => ({ person: handle(one.contact), since: iso(one.createdAt) })),
    peopleYouRestricted: user.restricting.map((one) => ({ person: handle(one.restricted), since: iso(one.createdAt) })),
    posts: posts.map((post) => ({
      address: page(post.id),
      kind: post.parentId ? "REPLY" : post.clip ? "CLIP" : post.type,
      replyTo: page(post.parentId),
      headline: post.headline,
      text: post.body,
      posted: iso(post.createdAt),
      happened: iso(post.eventAt),
      edited: iso(post.editedAt),
      firsthandAnalysisOrOpinion: post.stance,
      label: post.status,
      earlierWordings: post.revisions.map((revision) => ({ headline: revision.headline, text: revision.body, until: iso(revision.replacedAt), thenCorrected: revision.correction ? revision.note ?? true : false })),
      place: post.location?.name ?? null,
      exactPosition: post.preciseLocationOptIn && post.preciseLatitude !== null && post.preciseLongitude !== null ? { latitude: post.preciseLatitude, longitude: post.preciseLongitude, inWords: post.preciseLabel || null } : null,
      claims: post.claims.map((claim) => ({ text: claim.text, standing: claim.status })),
      links: post.links,
      files: post.media.map((item) => file(item.id)),
      takenDown: post.removedAt && post.removalReason && !["HIDDEN", "PENDING", "BY_REPORTER"].includes(post.removalReason) ? { at: iso(post.removedAt), reason: post.removalReason } : null,
      hiddenByYou: post.removalReason === "HIDDEN" ? iso(post.removedAt) : null,
      waitingForApproval: post.removalReason === "PENDING",
    })),
    evidenceYouAttached: [
      ...evidence.map((item) => ({ side: "for", claim: item.claim.text, onPost: page(item.claim.postId), type: item.type, address: item.url, title: item.title, note: item.note, file: file(item.mediaId), citedPost: page(item.linkedPostId), at: iso(item.createdAt) })),
      ...counterEvidence.map((item) => ({ side: "against", claim: item.claim.text, onPost: page(item.claim.postId), type: item.type, address: item.url, title: item.title, note: item.explanation, file: file(item.mediaId), citedPost: page(item.linkedPostId), at: iso(item.createdAt) })),
    ],
    files: media.map((item) => ({ address: file(item.id), kind: item.kind, type: item.mimeType, bytes: item.bytes, description: item.altText, uploaded: iso(item.createdAt), taken: iso(item.capturedAt), facesBlurred: item.faceBlurApplied, recordedWithTheAppsCamera: item.capturedInApp, metresFromThePostsPlace: item.capturedDistance, usedInPost: page(item.postId) })),
    messagesYouSent: messages.map((message) => ({
      to: message.conversation.isGroup ? { group: message.conversation.title, people: message.conversation.members.map((member) => handle(member.user)) } : handle(message.conversation.members[0]?.user) ?? "someone who has left Prosophic",
      text: message.removedAt ? null : message.body,
      at: iso(message.createdAt),
      shared: message.sharedUrl ? { address: message.sharedUrl, title: message.sharedTitle } : message.sharedPostId ? { post: page(message.sharedPostId) } : null,
      photo: file(message.mediaId),
      place: message.latitude !== null && message.longitude !== null ? { latitude: message.latitude, longitude: message.longitude, name: message.placeLabel } : null,
      pollAnswers: message.pollOptions.length ? message.pollOptions.map((option) => option.text) : null,
      forwarded: message.forwarded,
      takenDownByAModerator: Boolean(message.removedAt),
    })),
    following: follows.map((follow) => ({ person: handle(follow.user), place: follow.location?.name ?? null, newsTopic: follow.topic?.name ?? null, since: iso(follow.createdAt) })),
    followers: followers,
    blocked: blocks.map((block) => ({ person: handle(block.blocked), since: iso(block.createdAt) })),
    muted: mutes.map((mute) => ({ person: handle(mute.muted), since: iso(mute.createdAt) })),
    mutedWords: mutedWords.map((one) => ({ word: one.word, since: iso(one.createdAt) })),
    saved: saves.map((save) => ({ post: page(save.postId), folder: save.folder, at: iso(save.createdAt) })),
    pollAnswers: pollAnswers.map((answer) => ({ post: page(answer.poll.postId), answer: answer.option.text, at: iso(answer.createdAt) })),
    pollAnswersInGroups: chatPollAnswers.map((answer) => ({ conversation: answer.message.conversationId, question: answer.message.body, answer: answer.option.text, at: iso(answer.createdAt) })),
    eventAnswers: eventAnswers.map((answer) => ({ post: page(answer.event.postId), answer: answer.going ? "going" : "interested", at: iso(answer.createdAt) })),
    scheduledPosts: scheduled.map((row) => ({ toBePublished: iso(row.publishAt), whatYouWrote: row.post, couldNotBePublished: row.problem, scheduled: iso(row.createdAt) })),
    storiesUpNow: stories.map((story) => ({ words: story.text, file: story.mediaId, aDuet: story.duet, seenBy: story.views, likes: story._count.likes, added: iso(story.createdAt), goes: iso(story.expiresAt) })),
    likesOnStories: storyLikes.map((like) => ({ person: handle(like.story.author), at: iso(like.createdAt) })),
    reactionsToMessages: reactions.map((reaction) => ({ conversation: reaction.message.conversationId, message: reaction.message.id, reaction: reaction.emoji, at: iso(reaction.createdAt) })),
    likesRepostsAndMarks: votes.map((vote) => ({ what: vote.kind, post: page(vote.postId), evidence: vote.evidenceId ?? vote.counterEvidenceId, ...(vote.kind === "CORROBORATE" ? { metresFromThePostsPlace: vote.distance } : {}), at: iso(vote.createdAt) })),
    events: {
      following: eventsFollowed.map((one) => ({ event: `${site}/events/${one.incidentId}`, since: iso(one.createdAt), lastOpened: iso(one.seenAt) })),
      notesYouAdded: eventNotes.map((note) => ({ event: `${site}/events/${note.incidentId}`, kind: note.kind, text: note.text, source: note.sourceUrl, at: iso(note.createdAt), approved: iso(note.approvedAt), takenOff: iso(note.removedAt) })),
      questionsYouAsked: questions.map((question) => ({ event: `${site}/events/${question.incidentId}`, question: question.text, at: iso(question.createdAt) })),
      answersYouGave: answers.map((answer) => ({ event: `${site}/events/${answer.question.incidentId}`, question: answer.question.text, answer: answer.text, at: iso(answer.createdAt) })),
      markedSafe: safeMarks.map((mark) => ({ event: `${site}/events/${mark.incidentId}`, at: iso(mark.createdAt) })),
      coverageYouAskedFor: requests.map((request) => ({ event: `${site}/events/${request.incidentId}`, request: request.text, at: iso(request.createdAt), closed: iso(request.closedAt) })),
      coverageYouOffered: offers.map((offer) => ({ event: `${site}/events/${offer.request.incidentId}`, request: offer.request.text, at: iso(offer.createdAt) })),
    },
    appealsYouMade: appeals.map((appeal) => ({ post: page(appeal.postId), why: appeal.reason, state: appeal.status, decision: appeal.decisionNote, at: iso(appeal.createdAt), decided: iso(appeal.decidedAt) })),
    labelsYouGaveAsAVerifier: decisions.map((decision) => ({ post: page(decision.postId), as: decision.kind, label: decision.verdict, note: decision.note, sources: decision.sources, at: iso(decision.createdAt), withdrawn: iso(decision.withdrawnAt) })),
    flagsYouRaised: flags.map((flag) => ({ about: flag.kind, post: page(flag.postId), reason: flag.reason, state: flag.status, decision: flag.resolution, at: iso(flag.createdAt) })),
    feedbackYouSent: feedback.map((item) => ({ kind: item.kind, message: item.message, page: item.page, at: iso(item.createdAt) })),
    notifications: notifications.map((note) => ({ kind: note.kind, from: handle(note.actor), about: note.detail, post: page(note.postId), at: iso(note.createdAt), seen: iso(note.readAt) })),
  };
}
