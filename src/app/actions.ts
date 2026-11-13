"use server";

// Everything a signed-in person can do, as server functions. Each one checks who is asking before it does anything:
// these can be called directly, not only from this site's own forms.
import { refresh } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { signOut } from "@/auth";
import { deleteAccount } from "@/lib/accounts/deletion";
import { pauseAccount, unpauseAccount } from "@/lib/accounts/pause";
import { DomainError, domainRecord, keepProofFor, proveDomain } from "@/lib/accounts/domain";
import { SavedSearchError, removeSavedSearch, saveSearch } from "@/lib/search/saved";
import { setBell } from "@/lib/notifications/followed";
import { mutePost } from "@/lib/notifications/post-mutes";
import { nameChange, pronounsFrom } from "@/lib/accounts/about";
import { changeHandle, HANDLE_HELD_DAYS, HandleError } from "@/lib/accounts/handle";
import { confirmPhoneCode, forgetPhoneNumber, PhoneError, sendPhoneCode } from "@/lib/accounts/phone";
import { CheckMarkError, askForCheckMark, giveAskedCheckMark } from "@/lib/accounts/verified";
import { ListError, addToList, createList, deleteList, followAll, removeFromList, updateList } from "@/lib/social/lists";
import { TipError, sendTip } from "@/lib/accounts/tips";
import { AppealError, closeAppeal } from "@/lib/posts/appeals";
import { ACCOUNTS_COOKIE, SESSION_COOKIE, clearCookie, cookieOptions, endKept, keepForAnother, switchTo, tokensIn, writeKept } from "@/lib/accounts/on-this-phone";
import { attachEvidence } from "@/lib/claims/attach";
import { db } from "@/lib/db";
import { FeedbackError, handleFeedback, sendFeedback } from "@/lib/site/feedback";
import { LimitError, RULES, addressKey, allowed, take } from "@/lib/moderation/limits";
import { MessageError, acceptRequest, addToGroup, answerChatPoll, clearConversation, declineRequest, deleteMessage, editMessage, forwardMessage, leaveGroup, reactToMessage, sendMessage, setArchived, setBlocked, setDisappearing, setMessagesFrom, setMuted, setPinned, startGroup, markUnread } from "@/lib/messages";
import { FlagError, raiseFlag, resolveFlag } from "@/lib/moderation";
import { MuteError, addMutedWord, removeMutedWord, toggleMute } from "@/lib/moderation/mutes";
import { setNearbyAlerts } from "@/lib/notifications/nearby";
import { NOTIFICATION_CHOICES, setMutedNotifications } from "@/lib/notifications";
import { nearestPlaceName } from "@/lib/places/geocode";
import { setHomePlace } from "@/lib/places/home";
import { decideNearCopy } from "@/lib/media/near-copies";
import { createPost, PostError } from "@/lib/posts/create";
import { deletePost, describeFiles, editPost, setAiMade, setSensitive } from "@/lib/posts/manage";
import { VerificationError, appeal, decide, decideAppeal, withdraw } from "@/lib/posts/verification";
import { STATUS_WORDS, type Verdict } from "@/lib/posts/status";
import { CommentError, pinComment } from "@/lib/posts/comments";
import { hidePost, showPost } from "@/lib/posts/hidden";
import { approveComment, declineComment, removeComment, setLimits, toggleRestrict } from "@/lib/safety/comments";
import { endSignIn } from "@/lib/safety/sessions";
import { SlowModeError, setSlowMode } from "@/lib/posts/slow-mode";
import { watchPlace } from "@/lib/social/watch";
import { checkIn, startCheckIn } from "@/lib/safety/check-in";
import { resetNotInterested, setNotInterested } from "@/lib/posts/not-interested";
import { removeNote as removeCommunityNote } from "@/lib/posts/community-notes";
import { CommunityError, joinCommunity, manageMember, startCommunity, takeOutOfCommunity } from "@/lib/social/communities";
import { setFindable } from "@/lib/social/find";
import { CollabError, answerInvitation, inviteCollaborator, removeCollaborator } from "@/lib/posts/collaborators";
import { SafetyError, addContact, panic, removeContact } from "@/lib/safety/panic";
import { ComplaintError, decideComplaint, fileComplaint, fileCounterNotice } from "@/lib/safety/complaints";
import { ChildSafetyError, recordReportNumber } from "@/lib/safety/child-safety";
import { EventError, addNote, addToEvent, answerQuestion, approveNote, askAboutEvent, claimCoverage, closeRequest, mergeEvents, removeNote, requestCoverage, setMemorial, setSerious, startEvent, takeOutOfEvent, toggleFollowEvent, toggleSafe } from "@/lib/events";
import { ProfileError, linksFrom, pinPost, removeAvatar, removeCover, setAvatar, setCover, setPrivacy, websiteFrom } from "@/lib/accounts/profile";
import { getViewer, safeReturnPath, type Viewer } from "@/lib/accounts/session";
import { ownPostId } from "@/lib/site/text";
import { keptOn } from "@/lib/accounts/teens";
import { toggleFollow, toggleHelpful } from "@/lib/posts/votes";
import { setGenres } from "@/lib/accounts/interests";
import { cancelScheduled, publishScheduled, reschedule, ScheduleError } from "@/lib/posts/scheduled";
import { removeFolder, SaveError, setSaveFolder } from "@/lib/posts/saves";
import { renamed } from "@/lib/accounts/verified";
import { spotName } from "@/lib/places/geocode";
import { chooseLanguage } from "@/lib/site/i18n-server";
import { FixError, markFixed } from "@/lib/posts/fixed";

export type ActionResult = { error?: string; field?: string; ok?: string };

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** The signed-in person, or the browser is sent to sign in and brought back. */
async function viewerOrSignIn(returnTo: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/signin?callbackUrl=${encodeURIComponent(safeReturnPath(returnTo))}`);
  return viewer;
}

/** Attaches evidence for or against a claim. */
export async function attachEvidenceAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn(text(form, "returnTo"));
  // (a link to a post on this site is cited as that post, so its author is the source)
  const url = text(form, "url");
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const cited = url && host ? ownPostId(url, `${requestHeaders.get("x-forwarded-proto") ?? "http"}://${host}`) ?? ownPostId(url, `https://${host}`) : null;
  try {
    await attachEvidence(viewer.id, {
      claimId: text(form, "claimId"),
      side: text(form, "side"),
      evidence: {
        type: text(form, "type"),
        url: cited ? undefined : url || undefined,
        mediaId: text(form, "mediaId") || undefined,
        linkedPostId: cited ?? (text(form, "linkedPostId") || undefined),
        title: text(form, "title") || undefined,
        note: text(form, "note") || undefined,
      },
    });
  } catch (error) {
    if (error instanceof PostError) return { error: error.message, field: error.field };
    console.error("attaching evidence failed", error);
    return { error: "That evidence could not be saved. Please try again." };
  }
  refresh();
  return { ok: "Attached. The badge has been updated, and a fresh analysis is on its way." };
}

/** (Someone far past a person's pace is simply not counted again: lib/moderation/limits.ts. The page shows what stands.) */
async function unlessFlooding(work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (!(error instanceof LimitError)) throw error;
  }
}

export async function helpfulAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn(text(form, "returnTo"));
  const id = text(form, "id");
  await unlessFlooding(() => toggleHelpful(viewer.id, text(form, "side") === "countering" ? { counterEvidenceId: id } : { evidenceId: id }));
  refresh();
}

export async function followAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn(text(form, "returnTo"));
  const id = text(form, "id");
  const kind = text(form, "kind");
  if (kind === "user") await unlessFlooding(() => toggleFollow(viewer.id, { userId: id }));
  else if (kind === "place") await unlessFlooding(() => toggleFollow(viewer.id, { locationId: id }));
  else if (kind === "tag") await unlessFlooding(() => toggleFollow(viewer.id, { tag: id }));
  refresh();
}

/** The bell on a profile: told each time someone one follows posts, or not (lib/notifications/followed.ts). */
export async function bellAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn(text(form, "returnTo"));
  await setBell(viewer.id, text(form, "userId"), text(form, "on") === "yes");
  refresh();
}

/** Notifications for one post and its thread turned off, or on again (lib/notifications/post-mutes.ts). Whether they are off now. */
export async function mutePostAction(postId: string, off: boolean): Promise<boolean> {
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  return mutePost(viewer.id, String(postId), Boolean(off));
}

/** Makes a place a person's own: the one Local shows first. An empty name clears it. */
export async function setHomePlaceAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn(text(form, "returnTo"));
  await setHomePlace(viewer.id, text(form, "place"));
  refresh();
}

/**
 * Which town or city a position from the person's own device is in, so they need not type it. The position is rounded
 * to about a kilometre, used for this one lookup, and not kept; only a place name they then save is.
 */
export async function nearestPlaceAction(latitude: number, longitude: number): Promise<{ name?: string; error?: string }> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Sign in first." };
  try {
    const name = await nearestPlaceName(latitude, longitude);
    return name ? { name } : { error: "No town or city was found there just now. Type your place instead." };
  } catch {
    return { error: "That position could not be read. Type your place instead." };
  }
}

export async function flagAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn(text(form, "returnTo"));
  try {
    await raiseFlag(viewer.id, { kind: text(form, "kind"), factCheckId: text(form, "factCheckId") || undefined, postId: text(form, "postId") || undefined, reason: text(form, "reason") });
  } catch (error) {
    if (error instanceof FlagError) return { error: error.message };
    console.error("flagging failed", error);
    return { error: "That flag could not be saved. Please try again." };
  }
  refresh();
  return { ok: "Flagged. It is on the public record and a moderator will look at it." };
}

export async function resolveFlagAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/moderation");
  try {
    await resolveFlag(viewer, { flagId: text(form, "flagId"), upheld: text(form, "decision") === "uphold", resolution: text(form, "resolution") });
  } catch (error) {
    if (error instanceof FlagError) return { error: error.message };
    console.error("resolving a flag failed", error);
    return { error: "That decision could not be saved. Please try again." };
  }
  refresh();
  return { ok: "Resolved. The decision is public." };
}

/** Feedback to the people who run the site. Anyone may send it, signed in or not. */
export async function sendFeedbackAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await getViewer();
  try {
    await sendFeedback(viewer?.id ?? null, {
      kind: text(form, "kind"),
      message: String(form.get("message") ?? ""),
      page: text(form, "page"),
      fromApp: text(form, "fromApp") === "1",
      replyTo: text(form, "replyTo"),
      trap: text(form, "website"),
    });
  } catch (error) {
    if (error instanceof FeedbackError) return { error: error.message };
    console.error("sending feedback failed", error);
    return { error: "That could not be sent. Please try again." };
  }
  return { ok: "Thank you. Your feedback has been sent, and a person will read it." };
}

/** An administrator marks a piece of feedback as dealt with, puts it back, or deletes it. */
export async function handleFeedbackAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/feedback/inbox");
  const what = text(form, "what");
  try {
    await handleFeedback(viewer, text(form, "id"), what === "delete" ? "delete" : what === "reopen" ? "reopen" : "done");
  } catch (error) {
    if (error instanceof FeedbackError) return { error: error.message };
    console.error("handling feedback failed", error);
    return { error: "That could not be saved. Please try again." };
  }
  refresh();
  return {};
}

/** A person's own display name and bio. */
/** Sends a code to a phone number, to confirm it (lib/accounts/phone.ts). */
export async function sendPhoneCodeAction(phone: string): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-account");
  try {
    await sendPhoneCode(viewer.id, phone);
  } catch (error) {
    if (error instanceof PhoneError) return { error: error.message };
    throw error;
  }
  return { ok: "A code is on its way by text message." };
}

/** Checks the code: on a match, the account is a verified person. */
export async function confirmPhoneCodeAction(phone: string, code: string): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-account");
  try {
    await confirmPhoneCode(viewer.id, phone, code);
  } catch (error) {
    if (error instanceof PhoneError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Confirmed. Your profile says you are a verified person." };
}

/** Takes the confirmation away, and its fingerprint with it. */
export async function forgetPhoneNumberAction(): Promise<void> {
  const viewer = await viewerOrSignIn("/settings#settings-account");
  await forgetPhoneNumber(viewer.id);
  refresh();
}

/** Changes one's username, with its guards (lib/accounts/handle.ts). */
export async function changeHandleAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-profile");
  let name: string;
  try {
    name = await changeHandle(viewer.id, text(form, "username"));
  } catch (error) {
    if (error instanceof HandleError) return { error: error.message, field: "username" };
    throw error;
  }
  refresh();
  return { ok: `You are @${name} now. Links to your old username lead here for ${HANDLE_HELD_DAYS} days.` };
}

export async function updateProfileAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/");
  let website: string | null;
  let links: string[] = [];
  try {
    take("settings", viewer.id);
    website = websiteFrom(text(form, "website"));
    // (up to four more after it; with no website, the first of them is the website)
    links = linksFrom(form.getAll("link").map(String)).filter((link) => link !== website);
    if (!website && links.length) website = links.shift() ?? null;
  } catch (error) {
    return { error: (error as Error).message };
  }
  const displayName = text(form, "displayName").slice(0, 60) || null;
  // (a new name takes a check mark away until it is confirmed again: lib/accounts/verified.ts)
  const unverified = await renamed(viewer.id, displayName);
  // (the kind of reporter they say they are: shown beside, never instead of, whether WePeep confirmed who they are)
  const kind = text(form, "reporterType");
  const reporterType = kind === "CITIZEN" || kind === "JOURNALIST" || kind === "OUTLET" ? kind : null;
  // (a display name that changes is counted, for "About this account": lib/accounts/about.ts)
  const changed = await nameChange(viewer.id, displayName);
  await db.user.update({ where: { id: viewer.id }, data: { displayName, bio: text(form, "bio").slice(0, 500) || null, website, ...(form.has("link") ? { links } : {}), ...(form.has("reporterType") ? { reporterType } : {}), ...(form.has("pronouns") ? { pronouns: pronounsFrom(text(form, "pronouns")) } : {}), ...changed } });
  await keepProofFor(viewer.id, website);
  if (form.has("place")) await setHomePlace(viewer.id, text(form, "place"));
  refresh();
  return { ok: unverified ? "Saved. Your check mark went with your old name, until your account is confirmed again." : "Saved." };
}

/** The wide picture across the top of a person's own profile: one of their uploads (its id), or none. */
export async function coverAction(mediaId: string | null): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Sign in first." };
  try {
    take("settings", viewer.id);
    if (mediaId) await setCover(viewer.id, mediaId);
    else await removeCover(viewer.id);
  } catch (error) {
    if (error instanceof ProfileError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: mediaId ? "Cover saved." : "Cover taken off." };
}

/** Its reporter says a local issue is fixed, or that it is not after all (lib/posts/fixed.ts). */
export async function fixedAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  await markFixed(viewer.id, postId, text(form, "fixed") === "yes").catch((error: unknown) => {
    if (!(error instanceof FixError)) throw error;
  });
  refresh();
}

/** Pins one of one's own posts to the top of one's profile (three at most: a fourth unpins the oldest), or unpins it. */
export async function pinAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  await unlessFlooding(async () => {
    take("settings", viewer.id);
    await pinPost(viewer.id, postId, text(form, "pin") === "yes").catch((error: unknown) => {
      if (!(error instanceof ProfileError)) throw error;
    });
  });
  refresh();
}

/** Mutes someone, or unmutes them (lib/moderation/mutes.ts): they are not told. */
export async function muteAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn(text(form, "returnTo") || "/settings");
  await unlessFlooding(async () => {
    const userId = text(form, "userId");
    const muted = await db.mute.count({ where: { muterId: viewer.id, mutedId: userId } });
    // (the form says which it is to be: pressed twice, it does not undo itself)
    if ((text(form, "mute") === "yes") !== (muted > 0)) await toggleMute(viewer.id, userId);
  });
  refresh();
}

/** Mutes a word or phrase. */
export async function mutedWordAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings");
  try {
    await addMutedWord(viewer.id, text(form, "word"));
  } catch (error) {
    if (error instanceof MuteError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Muted." };
}

/** Unmutes a word or phrase. */
export async function unmuteWordAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/settings");
  await removeMutedWord(viewer.id, text(form, "wordId"));
  refresh();
}

/** Saves a search, to be told of new posts it finds (lib/search/saved.ts). */
export async function saveSearchAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const words = text(form, "q");
  const viewer = await viewerOrSignIn(`/search?q=${encodeURIComponent(words)}`);
  try {
    take("settings", viewer.id);
    await saveSearch(viewer.id, words);
  } catch (error) {
    if (error instanceof SavedSearchError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Saved. You will be told about new posts for it." };
}

// ---------------------------------------------------------------- lists, which are also starter packs (lib/social/lists.ts)

const listFields = (form: FormData) => ({ name: text(form, "name"), about: text(form, "about"), public: form.has("public") });

/** Makes a list, and opens it. */
export async function createListAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/");
  let id: string;
  try {
    take("settings", viewer.id);
    id = await createList(viewer.id, listFields(form));
  } catch (error) {
    if (error instanceof ListError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  redirect(`/lists/${id}`);
}

/** Changes a list's name, what it is about, and who may see it. */
export async function updateListAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const id = text(form, "listId");
  const viewer = await viewerOrSignIn(`/lists/${id}`);
  try {
    await updateList(viewer.id, id, listFields(form));
  } catch (error) {
    if (error instanceof ListError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Saved." };
}

export async function deleteListAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/");
  await deleteList(viewer.id, text(form, "listId"));
  redirect(`/u/${viewer.username}/follows?tab=lists`);
}

/** Puts someone on one's list, by their username. */
export async function addToListAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const id = text(form, "listId");
  const viewer = await viewerOrSignIn(`/lists/${id}`);
  try {
    take("settings", viewer.id);
    await addToList(viewer.id, id, text(form, "username"));
  } catch (error) {
    if (error instanceof ListError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Added." };
}

export async function removeFromListAction(form: FormData): Promise<void> {
  const id = text(form, "listId");
  const viewer = await viewerOrSignIn(`/lists/${id}`);
  await removeFromList(viewer.id, id, text(form, "userId"));
  refresh();
}

/** Follows everyone on a list (a starter pack). */
export async function followAllAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const id = text(form, "listId");
  const viewer = await viewerOrSignIn(`/lists/${id}`);
  try {
    const { added, left } = await followAll(viewer.id, id);
    refresh();
    if (left) return { ok: `You followed ${added} of them. You have followed a lot in the last hour: press again later for the rest.` };
    return { ok: added ? `You follow ${added} more ${added === 1 ? "person" : "people"} now.` : "You already follow everyone on it." };
  } catch (error) {
    if (error instanceof ListError) return { error: error.message };
    throw error;
  }
}

/** Its author closes an appeal: the pet is home, or the person found (lib/posts/appeals.ts). */
export async function closeAppealAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  try {
    await closeAppeal(viewer.id, postId);
  } catch (error) {
    if (!(error instanceof AppealError)) throw error;
  }
  refresh();
}

/** Stops a saved search. */
export async function removeSavedSearchAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/settings#settings-notifications");
  await removeSavedSearch(viewer.id, text(form, "searchId"));
  refresh();
}

/** A person's own profile picture: one of their uploads (its id), or none. */
export async function avatarAction(mediaId: string | null): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Sign in first." };
  try {
    take("settings", viewer.id);
    if (mediaId) await setAvatar(viewer.id, mediaId);
    else await removeAvatar(viewer.id);
  } catch (error) {
    if (error instanceof ProfileError || error instanceof LimitError) return { error: error.message };
    console.error("a profile picture could not be saved", error);
    return { error: "That picture could not be saved. Please try again." };
  }
  refresh();
  return { ok: mediaId ? "Saved." : "Removed." };
}

/** A person's own privacy choices, all of them as the Settings screen sends them (a box not ticked is "no"). */
export async function privacyAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings");
  try {
    take("settings", viewer.id);
    await setPrivacy(viewer.id, {
      showPlace: form.has("showPlace"),
      livesHere: form.has("livesHere"),
      searchable: form.has("searchable"),
      repliesFrom: text(form, "repliesFrom"),
      mentionsFrom: text(form, "mentionsFrom"),
      readReceipts: form.has("readReceipts"),
      showActive: form.has("showActive"),
      showFollows: form.has("showFollows"),
      coverSensitive: form.has("coverSensitive"),
      allowCopies: form.has("allowCopies"),
      ...(form.has("footageFrom") ? { footageFrom: text(form, "footageFrom") } : {}),
    });
  } catch (error) {
    if (error instanceof ProfileError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Saved." };
}

/**
 * Whether a person shows when they are active (the Inbox's choice beside its title, the owner, 22 October 2026; the
 * same as Settings' "Show people I talk with when I was last here"): `show` is "yes" or "no". Works both ways, as there.
 */
export async function activityStatusAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/inbox");
  try {
    take("settings", viewer.id);
  } catch {
    return;
  }
  await db.user.update({ where: { id: viewer.id }, data: { showActive: text(form, "show") === "yes" } });
  refresh();
}

/** Which kinds of notification a person wants: every kind whose box is NOT ticked is switched off. */
export async function notificationChoicesAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings");
  try {
    take("settings", viewer.id);
  } catch (error) {
    return { error: (error as Error).message };
  }
  await setMutedNotifications(viewer.id, NOTIFICATION_CHOICES.map((choice) => choice.key).filter((key) => !form.has(`tell-${key}`)));
  await setNearbyAlerts(viewer.id, form.has("nearbyAlerts"), Number(text(form, "nearbyRadiusKm")) || null, form.has("coverageAlerts"));
  // (the places they watch, in the same list: one unticked is watched no more, and still followed: lib/social/watch.ts)
  const watched = await db.follow.findMany({ where: { followerId: viewer.id, alerts: true, locationId: { not: null } }, select: { locationId: true } });
  for (const { locationId } of watched) if (locationId && !form.has(`watch-${locationId}`)) await watchPlace(viewer.id, locationId, false);
  refresh();
  return { ok: "Saved." };
}

/**
 * The words for an exact position the person is about to share with a post (the street, the neighbourhood, the
 * town), shown in the editor instead of the numbers. Empty when they could not be found just now.
 */
export async function spotNameAction(latitude: number, longitude: number): Promise<{ name?: string }> {
  const viewer = await getViewer();
  if (!viewer) return {};
  try {
    const name = await spotName(latitude, longitude);
    return name ? { name } : {};
  } catch {
    return {};
  }
}

/** The genres of short video a person wants to watch (Settings; lib/clips/genres.ts). */
export async function genresAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings");
  try {
    take("settings", viewer.id);
  } catch (error) {
    return { error: (error as Error).message };
  }
  await setGenres(viewer.id, form.getAll("genre").map(String));
  refresh();
  return { ok: "Saved." };
}

/** Signs the person out on every device: every sign-in session of theirs is ended, this one too. */
export async function signOutEverywhereAction(): Promise<void> {
  const viewer = await viewerOrSignIn("/settings");
  await db.session.deleteMany({ where: { userId: viewer.id } });
  redirect("/signin?everywhere=1");
}

/**
 * Deletes the signed-in person's own account and everything they made. They type their username to confirm, so it is
 * never done by a stray click. Nobody can delete anyone else's account with this.
 */
export async function deleteAccountAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/");
  if (text(form, "confirm").toLowerCase() !== viewer.username.toLowerCase()) return { error: "Type your username exactly to confirm." };
  // Signed out first (while the session still exists to be ended), then deleted.
  await signOut({ redirect: false });
  try {
    await deleteAccount(viewer.id);
  } catch (error) {
    console.error("deleting an account failed", error);
    return { error: "Your account could not be deleted just now. You have been signed out; sign in and try again, or email us and we will do it for you." };
  }
  redirect("/?account=deleted");
}

/** Proves the profile's website is one's own (lib/accounts/domain.ts): the record to add, the first time; then a look for it. */
export async function proveWebsiteAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-profile");
  try {
    take("settings", viewer.id);
  } catch (error) {
    return { error: (error as Error).message };
  }
  if (text(form, "step") === "record") {
    await domainRecord(viewer.id);
    refresh();
    return { ok: "Add the record to your website's DNS, then check." };
  }
  try {
    const host = await proveDomain(viewer.id);
    refresh();
    return { ok: `${host} is proved yours.` };
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message };
    throw error;
  }
}

/** The language the app is shown in, kept with the account (lib/site/i18n.ts); null: the phone's own. */
export async function languageAction(chosen: string | null): Promise<void> {
  const viewer = await viewerOrSignIn("/settings#settings-look");
  await chooseLanguage(viewer.id, chosen ? String(chosen) : null);
  refresh();
}

/** Asks for a check mark (lib/accounts/verified.ts): what WePeep should confirm the account is, and how. */
export async function askCheckMarkAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-profile");
  try {
    take("settings", viewer.id);
    await askForCheckMark(viewer.id, { as: text(form, "as"), how: text(form, "how") });
  } catch (error) {
    if (error instanceof CheckMarkError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Sent. An administrator will look at it, and you will be told what they decide." };
}

/** An administrator gives the check mark an account asked for, from the feedback inbox. */
export async function giveCheckMarkAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/feedback/inbox");
  try {
    await giveAskedCheckMark(viewer, text(form, "feedbackId"), text(form, "as"));
  } catch (error) {
    if (error instanceof CheckMarkError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Given. They have been told." };
}

/** Pauses one's account (lib/accounts/pause.ts) and signs out on this device: signing in again brings it back. */
export async function pauseAccountAction(): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-account");
  await pauseAccount(viewer.id);
  await signOut({ redirect: false });
  redirect("/?account=paused");
}

/** Brings one's paused account back, for an account still signed in somewhere (lib/accounts/pause.ts). */
export async function unpauseAccountAction(): Promise<void> {
  const viewer = await viewerOrSignIn("/settings#settings-account");
  await unpauseAccount(viewer.id);
  refresh();
}

// ---------------------------------------------------------------- private messages

/** What is being shared with a message, if anything, from the form's hidden fields. */
function shareFrom(form: FormData) {
  const postId = text(form, "sharePostId");
  if (postId) return { kind: "post" as const, postId };
  const url = text(form, "shareUrl");
  if (url) return { kind: "article" as const, url, title: text(form, "shareTitle") || url, source: text(form, "shareSource") || undefined };
  return undefined;
}

/** A poll asked with a message (in a group): its answers, when the form opened one. */
function pollFrom(form: FormData) {
  if (!text(form, "poll")) return undefined;
  return { options: form.getAll("pollOption").map((value) => String(value).trim()).filter(Boolean) };
}

/** A place shared with a message ("Location"): where, and its name in words. */
function locationFrom(form: FormData) {
  const latitude = Number(text(form, "latitude"));
  const longitude = Number(text(form, "longitude"));
  if (!text(form, "latitude") || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return undefined;
  return { latitude, longitude, label: text(form, "placeLabel") || undefined };
}

/**
 * Sends a private message: in a conversation the person is in, or to one or more usernames ("to", separated by commas
 * or spaces). To one person, it starts the conversation or finds the one the two already have; to several, it starts a
 * group. The browser then shows the conversation.
 */
export async function sendMessageAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn(text(form, "returnTo") || "/messages");
  const conversationId = text(form, "conversationId");
  const content = { body: text(form, "body"), share: shareFrom(form), mediaId: text(form, "mediaId") || undefined, replyToId: text(form, "replyToId") || undefined, poll: pollFrom(form), location: locationFrom(form) };
  let sent: { conversationId: string };
  try {
    if (conversationId) {
      sent = await sendMessage(viewer.id, { conversationId, ...content });
    } else {
      const names = [...new Set(text(form, "to").split(/[\s,;]+/).map((name) => name.replace(/^@/, "").toLowerCase()).filter(Boolean))];
      if (names.length === 0) return { error: "Say who the message is for.", field: "to" };
      const people = await db.user.findMany({ where: { username: { in: names } }, select: { id: true, username: true } });
      const missing = names.filter((name) => !people.some((person) => person.username === name));
      if (missing.length) return { error: `There is no one called ${missing.map((name) => `@${name}`).join(", ")} on WePeep.`, field: "to" };
      const others = people.filter((person) => person.id !== viewer.id);
      if (others.length === 0) return { error: "That is you.", field: "to" };
      sent = others.length === 1
        ? await sendMessage(viewer.id, { toUserId: others[0].id, ...content })
        : await startGroup(viewer.id, { userIds: others.map((person) => person.id), title: text(form, "title") || undefined, ...content });
    }
  } catch (error) {
    if (error instanceof MessageError) return { error: error.message };
    console.error("sending a message failed", error);
    return { error: "That message could not be sent. Please try again." };
  }
  // (a new conversation is opened; an answer to one message goes back to the conversation without the "answering" mark)
  if (!conversationId || content.replyToId) redirect(`/messages/${sent.conversationId}`);
  refresh();
  return {};
}

/** "Forward" (lib/messages/index.ts): a message passed on to one of the person's conversations, or to someone by username. */
export async function forwardMessageAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/messages");
  const messageId = text(form, "messageId");
  const conversationId = text(form, "conversationId");
  let sent: { conversationId: string };
  try {
    if (conversationId) {
      sent = await forwardMessage(viewer.id, messageId, { conversationId });
    } else {
      const username = text(form, "to").replace(/^@/, "").toLowerCase();
      if (!username) return { error: "Say who it is for.", field: "to" };
      const person = await db.user.findUnique({ where: { username }, select: { id: true } });
      if (!person) return { error: `There is no one called @${username} on WePeep.`, field: "to" };
      if (person.id === viewer.id) return { error: "That is you.", field: "to" };
      sent = await forwardMessage(viewer.id, messageId, { toUserId: person.id });
    }
  } catch (error) {
    if (error instanceof MessageError) return { error: error.message };
    throw error;
  }
  redirect(`/messages/${sent.conversationId}`);
}

/** An answer to a poll in a group: chosen, changed, or taken back (lib/messages/index.ts). */
export async function chatPollAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/messages");
  try {
    await answerChatPoll(viewer.id, text(form, "messageId"), text(form, "optionId"));
  } catch (error) {
    if (!(error instanceof MessageError)) throw error;
  }
  refresh();
}

/** A request, accepted (it joins the inbox) or declined (it goes, and its sender cannot write again). */
export async function answerRequestAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/messages");
  const conversationId = text(form, "conversationId");
  const accept = text(form, "answer") === "accept";
  try {
    if (accept) await acceptRequest(viewer.id, conversationId);
    else await declineRequest(viewer.id, conversationId);
  } catch (error) {
    if (!(error instanceof MessageError)) throw error;
  }
  redirect(accept ? `/messages/${conversationId}` : "/inbox?view=requests");
}

/** Mutes a conversation or takes the mute off (form field "mute": "yes" or "no"). */
export async function muteConversationAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/messages");
  try {
    await setMuted(viewer.id, text(form, "conversationId"), text(form, "mute") === "yes");
  } catch (error) {
    if (!(error instanceof MessageError)) throw error;
  }
  refresh();
}

/** Pins a conversation to the top of the inbox, or unpins it (form field "pin": "yes" or "no"). */
export async function pinConversationAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/messages");
  try {
    await setPinned(viewer.id, text(form, "conversationId"), text(form, "pin") === "yes");
  } catch (error) {
    if (!(error instanceof MessageError)) throw error;
  }
  refresh();
}

/** Archives a conversation, or brings it back to the inbox (form field "archive": "yes" or "no"). */
export async function archiveConversationAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/messages");
  const archive = text(form, "archive") === "yes";
  try {
    await setArchived(viewer.id, text(form, "conversationId"), archive);
  } catch (error) {
    if (!(error instanceof MessageError)) throw error;
  }
  if (archive) redirect("/inbox");
  refresh();
}

/** Marks a conversation unread (lib/messages markUnread), and goes back to the Inbox, where it shows as new. */
export async function markUnreadAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/inbox");
  await markUnread(viewer.id, text(form, "conversationId"));
  redirect("/inbox");
}

/** The same from a list, by a swipe (components/messages/swipes.tsx): the list stays where it is. */
export async function archiveFromListAction(conversationId: string, archive: boolean): Promise<void> {
  const viewer = await viewerOrSignIn("/inbox");
  try {
    await setArchived(viewer.id, String(conversationId), Boolean(archive));
  } catch (error) {
    if (!(error instanceof MessageError)) throw error;
  }
  refresh();
}

/** Deletes a conversation from the person's own inbox (the others keep theirs). */
export async function clearConversationAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/messages");
  try {
    await clearConversation(viewer.id, text(form, "conversationId"));
  } catch (error) {
    if (!(error instanceof MessageError)) throw error;
  }
  redirect("/inbox");
}

export async function leaveGroupAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/messages");
  try {
    await leaveGroup(viewer.id, text(form, "conversationId"));
  } catch (error) {
    if (!(error instanceof MessageError)) throw error;
  }
  redirect("/inbox");
}

export async function addToGroupAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/messages");
  const username = text(form, "username").replace(/^@/, "").toLowerCase();
  const person = username ? await db.user.findUnique({ where: { username }, select: { id: true } }) : null;
  if (!person) return { error: username ? `There is no one called @${username} on WePeep.` : "Type their username." };
  try {
    await addToGroup(viewer.id, text(form, "conversationId"), person.id);
  } catch (error) {
    if (error instanceof MessageError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: `@${username} is in the group now.` };
}

/** Reports a message to the moderators, who then see that message (and only that one). */
export async function reportMessageAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/messages");
  try {
    await raiseFlag(viewer.id, { kind: text(form, "kind"), messageId: text(form, "messageId"), reason: text(form, "reason") });
  } catch (error) {
    if (error instanceof FlagError) return { error: error.message };
    throw error;
  }
  return { ok: "Reported. A moderator will look at this message. You can also block the person." };
}

export async function deleteMessageAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/messages");
  await deleteMessage(viewer.id, text(form, "messageId"));
  refresh();
}

/** Says a post shows injury, violence or death, or not (its author, or a moderator). */
export async function sensitiveAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  await unlessFlooding(async () => {
    take("settings", viewer.id);
    await setSensitive(viewer.id, postId, text(form, "sensitive") === "yes").catch((error: unknown) => {
      if (!(error instanceof PostError)) throw error;
    });
  });
  refresh();
}

/** Says a post's pictures or videos were made with AI, or takes it back (its author, or a moderator: lib/posts/manage.ts). */
export async function aiMadeAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  await unlessFlooding(async () => {
    take("settings", viewer.id);
    await setAiMade(viewer.id, postId, text(form, "aiMade") === "yes").catch((error: unknown) => {
      if (!(error instanceof PostError)) throw error;
    });
  });
  refresh();
}

/** Puts a saved post in a folder, a new one, or none (lib/posts/saves.ts): the folder it is in now, or why not. */
export async function saveFolderAction(postId: string, folder: string | null): Promise<{ folder?: string | null; error?: string }> {
  const viewer = await viewerOrSignIn("/saved");
  try {
    return { folder: await setSaveFolder(viewer.id, String(postId), folder === null ? null : String(folder)) };
  } catch (error) {
    if (error instanceof SaveError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
}

/**
 * "Add another account" (You; lib/accounts/on-this-phone.ts): the account in use stays signed in on this phone, kept aside, and the
 * page then opens the sign-in. False when nobody is signed in, or the phone has as many accounts as it may.
 */
export async function addAccountAction(): Promise<boolean> {
  const jar = await cookies();
  const keep = await keepForAnother(jar.get(SESSION_COOKIE)?.value ?? null, tokensIn(jar.get(ACCOUNTS_COOKIE)?.value));
  if (!keep) return false;
  writeKept(jar, keep);
  clearCookie(jar, SESSION_COOKIE);
  return true;
}

/** Switches to an account kept on this phone; the one in use is kept, and this phone's notifications go along. */
export async function switchAccountAction(userId: string): Promise<boolean> {
  const jar = await cookies();
  const to = await switchTo(jar.get(SESSION_COOKIE)?.value ?? null, tokensIn(jar.get(ACCOUNTS_COOKIE)?.value), String(userId));
  if (!to) return false;
  jar.set(SESSION_COOKIE, to.token, cookieOptions(to.expires));
  writeKept(jar, to.keep);
  return true;
}

/** Signs out every account on this phone: the ones kept aside, then the one in use. */
export async function signOutPhoneAction(): Promise<void> {
  const jar = await cookies();
  await endKept(tokensIn(jar.get(ACCOUNTS_COOKIE)?.value));
  clearCookie(jar, ACCOUNTS_COOKIE);
  await signOut({ redirect: false });
}

/** Takes a folder away: what was in it stays saved. */
export async function removeFolderAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/saved");
  await removeFolder(viewer.id, text(form, "folder"));
  redirect("/saved");
}

/** Publishes a scheduled post now (lib/posts/scheduled.ts): where it is, or why it cannot be published. */
export async function publishScheduledAction(scheduledId: string): Promise<{ url?: string; error?: string }> {
  const viewer = await viewerOrSignIn("/outbox");
  try {
    const published = await publishScheduled(String(scheduledId), { byAuthor: viewer.id });
    return published ? { url: published.url } : { error: "That post is no longer waiting to be published." };
  } catch (error) {
    if (error instanceof ScheduleError) return { error: error.message };
    throw error;
  }
}

/** Sets a scheduled post for another time. */
export async function rescheduleAction(scheduledId: string, when: string): Promise<{ error?: string }> {
  const viewer = await viewerOrSignIn("/outbox");
  try {
    await reschedule(viewer.id, String(scheduledId), String(when));
    return {};
  } catch (error) {
    if (error instanceof ScheduleError) return { error: error.message };
    throw error;
  }
}

/** Cancels a scheduled post: what was written goes. */
export async function cancelScheduledAction(scheduledId: string): Promise<void> {
  const viewer = await viewerOrSignIn("/outbox");
  await cancelScheduled(viewer.id, String(scheduledId));
}

/** Reacts to a message, changes the reaction, or takes it back (lib/messages/index.ts). */
export async function reactAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/messages");
  await reactToMessage(viewer.id, text(form, "messageId"), text(form, "emoji")).catch((error: unknown) => {
    if (!(error instanceof MessageError)) throw error;
  });
  refresh();
}

/** Changes the words of one's own message, soon after it was sent. */
export async function editMessageAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/messages");
  try {
    await editMessage(viewer.id, text(form, "messageId"), String(form.get("body") ?? ""));
  } catch (error) {
    if (error instanceof MessageError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Changed." };
}

/** Disappearing messages in a conversation: after so many hours, or off. */
export async function disappearingAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/messages");
  const hours = Number(text(form, "hours")) || null;
  await setDisappearing(viewer.id, text(form, "conversationId"), hours).catch((error: unknown) => {
    if (!(error instanceof MessageError)) throw error;
  });
  refresh();
}

/**
 * Blocks or unblocks a person (from a conversation, a request, their profile, or the list in Settings). Blocking
 * whoever sent a request also declines it ("request": the conversation's id).
 */
export async function blockAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn(text(form, "returnTo") || "/messages");
  const blocking = text(form, "block") === "yes";
  await unlessFlooding(async () => {
    take("block", viewer.id);
    await setBlocked(viewer.id, text(form, "userId"), blocking);
  });
  const request = text(form, "request");
  if (blocking && request) {
    await declineRequest(viewer.id, request).catch((error: unknown) => {
      if (!(error instanceof MessageError)) throw error;
    });
    redirect("/inbox?view=requests");
  }
  refresh();
}

export async function messagesFromAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/messages");
  try {
    await setMessagesFrom(viewer.id, text(form, "messagesFrom"));
  } catch (error) {
    if (error instanceof MessageError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Saved." };
}

// ---------------------------------------------------------------- an author's own post

export async function editPostAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}/edit`);
  let edited: { id: string; rootId: string };
  try {
    edited = await editPost(viewer.id, postId, { headline: form.has("headline") ? text(form, "headline") : undefined, body: text(form, "body"), correction: form.get("correction") === "on", note: text(form, "note") || undefined });
    // (and what its pictures and videos show, for people who cannot see them)
    const described = Object.fromEntries([...form.keys()].filter((key) => key.startsWith("alt-")).map((key) => [key.slice(4), text(form, key)]));
    if (Object.keys(described).length) await describeFiles(viewer.id, postId, described);
  } catch (error) {
    if (error instanceof PostError) return { error: error.message, field: error.field };
    console.error("editing a post failed", error);
    return { error: "That edit could not be saved. Please try again." };
  }
  redirect(edited.rootId === edited.id ? `/post/${edited.id}` : `/post/${edited.rootId}#post-${edited.id}`);
}

export async function deletePostAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  let rootId: string | null;
  try {
    ({ rootId } = await deletePost(viewer.id, postId));
  } catch (error) {
    if (error instanceof PostError) redirect(`/post/${postId}`);
    throw error;
  }
  if (rootId) redirect(`/post/${rootId}`);
  const left = await db.post.findUnique({ where: { id: postId }, select: { id: true } });
  redirect(left ? `/post/${postId}` : `/u/${viewer.username}?deleted=1`);
}

const VERDICTS: readonly Verdict[] = ["VERIFIED", "DISPUTED", "FALSE"];
const verdictIn = (form: FormData, name: string): Verdict | null => VERDICTS.find((verdict) => verdict === text(form, name)) ?? null;

/** A verifier labels a post Verified, Disputed or False, saying what was checked, with the sources (lib/posts/verification.ts). */
export async function verifyAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  const verdict = verdictIn(form, "verdict");
  if (!verdict) return { error: "Choose Verified, Disputed or False.", field: "verdict" };
  try {
    const label = await decide(viewer.id, postId, verdict, text(form, "note"), text(form, "sources").split(/\s+/).filter(Boolean));
    refresh();
    return { ok: `Saved. Its label is now ${STATUS_WORDS[label]}, and its reporter has been told.` };
  } catch (error) {
    if (error instanceof VerificationError) return { error: error.message };
    console.error("a verifier's decision could not be saved", error);
    return { error: "That decision could not be saved. Please try again." };
  }
}

/** A verifier takes back the decision standing on a post: its claims' evidence decides its label again. */
export async function withdrawVerdictAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  await withdraw(viewer.id, postId).catch((error: unknown) => {
    if (!(error instanceof VerificationError)) throw error;
  });
  refresh();
}

/** The author asks for a Disputed or False label to be looked at again. */
export async function appealAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  try {
    await appeal(viewer.id, postId, text(form, "reason"));
  } catch (error) {
    if (error instanceof VerificationError) return { error: error.message, field: "reason" };
    console.error("an appeal could not be saved", error);
    return { error: "That appeal could not be sent. Please try again." };
  }
  refresh();
  return { ok: "Sent. A verifier who did not make the decision will look at it, and you will be told what they decide." };
}

/** A verifier decides an appeal: upheld (with the label it should have, or none: the evidence decides), or not. */
export async function decideAppealAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/verify");
  const upheld = text(form, "upheld");
  if (upheld !== "yes" && upheld !== "no") return { error: "Choose whether the appeal is upheld.", field: "upheld" };
  try {
    await decideAppeal(viewer.id, text(form, "appealId"), upheld === "yes", text(form, "note"), upheld === "yes" ? verdictIn(form, "verdict") : null);
  } catch (error) {
    if (error instanceof VerificationError) return { error: error.message };
    console.error("an appeal could not be decided", error);
    return { error: "That could not be saved. Please try again." };
  }
  refresh();
  return { ok: "Decided. The reporter has been told." };
}

/** Its author pins a comment above the others on their post, or unpins it (lib/posts/comments.ts). */
export async function pinCommentAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  await pinComment(viewer.id, postId, text(form, "commentId") || null).catch((error: unknown) => {
    if (!(error instanceof CommentError)) throw error;
  });
  refresh();
}

// ---------------------------------------------------------------- events (lib/events)

/** Runs something done on an event's page and says how it went, in words the person can act on. */
async function onEvent(returnTo: string, work: (viewerId: string) => Promise<unknown>, done: string): Promise<ActionResult> {
  const viewer = await viewerOrSignIn(returnTo);
  try {
    await work(viewer.id);
  } catch (error) {
    if (error instanceof EventError) return { error: error.message };
    console.error("something on an event could not be done", error);
    return { error: "That could not be saved. Please try again." };
  }
  refresh();
  return { ok: done };
}

/** Starts an event from a report, and goes to it. */
export async function startEventAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  let id: string;
  try {
    id = await startEvent(viewer.id, postId, text(form, "title") || undefined);
  } catch (error) {
    if (error instanceof EventError) redirect(`/post/${postId}`);
    throw error;
  }
  redirect(`/events/${id}`);
}

export async function addToEventAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const postId = text(form, "postId");
  return onEvent(`/post/${postId}`, (viewerId) => addToEvent(viewerId, postId, text(form, "incidentId")), "Added. It is on the event's page now.");
}

export async function takeOutOfEventAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  await onEvent(text(form, "returnTo") || `/post/${postId}`, (viewerId) => takeOutOfEvent(viewerId, postId), "");
}

export async function mergeEventsAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const from = text(form, "incidentId");
  const into = text(form, "intoId");
  const result = await onEvent(`/events/${from}`, (viewerId) => mergeEvents(viewerId, from, into), "Merged.");
  if (result.ok) redirect(`/events/${into}`);
  return result;
}

export async function seriousAction(form: FormData): Promise<void> {
  const id = text(form, "incidentId");
  await onEvent(`/events/${id}`, (viewerId) => setSerious(viewerId, id, text(form, "serious") === "yes"), "");
}

export async function eventNoteAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const id = text(form, "incidentId");
  const kind = text(form, "kind");
  if (kind !== "KNOWN" && kind !== "UNKNOWN" && kind !== "BACKGROUND") return { error: "Which kind of note is it?" };
  return onEvent(`/events/${id}`, (viewerId) => addNote(viewerId, id, kind, text(form, "text"), text(form, "sourceUrl") || null), kind === "BACKGROUND" ? "Sent. A moderator will look at it before it is shown." : "Added to the card.");
}

export async function approveEventNoteAction(form: FormData): Promise<void> {
  await onEvent(text(form, "returnTo") || "/", (viewerId) => approveNote(viewerId, text(form, "noteId")), "");
}

export async function removeEventNoteAction(form: FormData): Promise<void> {
  await onEvent(text(form, "returnTo") || "/", (viewerId) => removeNote(viewerId, text(form, "noteId")), "");
}

export async function followEventAction(form: FormData): Promise<void> {
  const id = text(form, "incidentId");
  await onEvent(`/events/${id}`, (viewerId) => toggleFollowEvent(viewerId, id), "");
}

export async function askQuestionAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const id = text(form, "incidentId");
  const nearby = form.has("nearby");
  return onEvent(
    `/events/${id}#questions`,
    (viewerId) => askAboutEvent(viewerId, id, text(form, "text"), { nearby }),
    nearby ? "Asked. You will be told when someone who was there answers, and people near it who asked to be told have been asked to go." : "Asked. You will be told when someone who was there answers.",
  );
}

export async function answerQuestionAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  return onEvent(text(form, "returnTo") || "/", (viewerId) => answerQuestion(viewerId, text(form, "questionId"), text(form, "text")), "Answered.");
}

export async function safeAction(form: FormData): Promise<void> {
  const id = text(form, "incidentId");
  await onEvent(`/events/${id}`, (viewerId) => toggleSafe(viewerId, id), "");
}

export async function requestCoverageAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const id = text(form, "incidentId");
  return onEvent(`/events/${id}`, (viewerId) => requestCoverage(viewerId, id, text(form, "text")), "Asked. It is on the board, and people near it who asked to be told have been.");
}

export async function claimCoverageAction(form: FormData): Promise<void> {
  await onEvent(text(form, "returnTo") || "/requests#coverage", (viewerId) => claimCoverage(viewerId, text(form, "requestId")), "");
}

export async function closeRequestAction(form: FormData): Promise<void> {
  await onEvent(text(form, "returnTo") || "/requests#coverage", (viewerId) => closeRequest(viewerId, text(form, "requestId")), "");
}

// ---------------------------------------------------------------- safety and source protection (lib/safety, lib/posts/hidden.ts)

/** Hides one of one's own posts from everyone else (it can be shown again). */
export async function hidePostAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  await hidePost(viewer.id, postId).catch((error: unknown) => {
    if (!(error instanceof PostError)) throw error;
  });
  refresh();
}

/** Shows a post one hid again. */
export async function showPostAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  await showPost(viewer.id, postId).catch((error: unknown) => {
    if (!(error instanceof PostError)) throw error;
  });
  refresh();
}

/** The reporter approves, declines, or takes down a comment on their post (lib/safety/comments.ts). */
async function onComment(form: FormData, work: (viewerId: string, commentId: string) => Promise<unknown>): Promise<void> {
  const viewer = await viewerOrSignIn("/");
  await work(viewer.id, text(form, "commentId")).catch((error: unknown) => {
    if (!(error instanceof CommentError)) throw error;
  });
  refresh();
}
export async function approveCommentAction(form: FormData): Promise<void> {
  await onComment(form, approveComment);
}
export async function declineCommentAction(form: FormData): Promise<void> {
  await onComment(form, declineComment);
}
export async function removeCommentAction(form: FormData): Promise<void> {
  await onComment(form, removeComment);
}

/** Restricts someone, or stops (they are not told). */
export async function restrictAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn(text(form, "returnTo") || "/settings");
  await unlessFlooding(async () => {
    take("block", viewer.id);
    const userId = text(form, "userId");
    const restricted = await db.restrict.count({ where: { restricterId: viewer.id, restrictedId: userId } });
    // (the form says which it is to be: pressed twice, it does not undo itself)
    if ((text(form, "restrict") === "yes") !== (restricted > 0)) {
      await toggleRestrict(viewer.id, userId).catch((error: unknown) => {
        if (!(error instanceof CommentError)) throw error;
      });
    }
  });
  refresh();
}

/** The panic button: what the person chose it to do (lib/safety/panic.ts). The phone does the rest itself. */
export async function panicAction(): Promise<{ hidden: number; told: number; signedOut: boolean } | { error: string }> {
  const viewer = await getViewer();
  if (!viewer) return { hidden: 0, told: 0, signedOut: true };
  try {
    return await panic(viewer.id);
  } catch (error) {
    if (error instanceof SafetyError) return { error: error.message };
    throw error;
  }
}

/** Safety and source protection, in Settings: anonymous by default, the place's delay, the panic button, comments, Limits. */
export async function safetySettingsAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-safety");
  try {
    take("settings", viewer.id);
  } catch (error) {
    return { error: (error as Error).message };
  }
  const delay = Number(text(form, "placeDelayMinutes"));
  const days = Number(text(form, "limitsDays"));
  const words = text(form, "hiddenCommentWords").split(",").map((word) => word.trim()).filter(Boolean).slice(0, 100).join(", ").slice(0, 2000);
  await db.user.update({
    where: { id: viewer.id },
    data: await keptOn(viewer.id, {
      anonymousByDefault: form.has("anonymousByDefault"),
      placeDelayMinutes: [0, 30, 60, 180].includes(delay) ? delay : 0,
      panicHide: form.has("panicHide"),
      panicTell: form.has("panicTell"),
      panicSignOut: form.has("panicSignOut"),
      approveComments: form.has("approveComments"),
      hiddenCommentWords: words || null,
    }),
  });
  // ("Limits": left as they are unless a length is chosen; "off" ends them)
  if (text(form, "limitsDays") === "off") await setLimits(viewer.id, null);
  else if ([1, 3, 7, 14, 28].includes(days)) await setLimits(viewer.id, days);
  refresh();
  return { ok: "Saved." };
}

/** An emergency contact, by username; or taken off (`remove`: their id). */
export async function emergencyContactAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-safety");
  const off = text(form, "remove");
  try {
    take("settings", viewer.id);
    if (off) await removeContact(viewer.id, off);
    else await addContact(viewer.id, text(form, "username"));
  } catch (error) {
    if (error instanceof SafetyError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: off ? "Taken off." : "Added. They have been told." };
}

/** What the feeds show, and which one Home opens on. */
export async function feedSettingsAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-feed");
  try {
    take("settings", viewer.id);
  } catch (error) {
    return { error: (error as Error).message };
  }
  const feed = text(form, "defaultFeed");
  await db.user.update({ where: { id: viewer.id }, data: { hideUnverified: form.has("hideUnverified"), defaultFeed: ["following", "breaking"].includes(feed) ? feed : null } });
  refresh();
  return { ok: "Saved." };
}

/** Quiet hours: no notification on the phone between two hours, in the person's own time zone. */
export async function quietHoursAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-notifications");
  try {
    take("settings", viewer.id);
  } catch (error) {
    return { error: (error as Error).message };
  }
  const on = form.has("quietHours");
  const from = Number(text(form, "quietFrom"));
  const to = Number(text(form, "quietTo"));
  const zone = text(form, "quietZone").slice(0, 64);
  let known = true;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone || "UTC" });
  } catch {
    known = false;
  }
  if (on && (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > 23 || to < 0 || to > 23 || from === to)) return { error: "Choose when quiet hours start and end." };
  await db.user.update({ where: { id: viewer.id }, data: on ? { quietFrom: from, quietTo: to, quietZone: known && zone ? zone : "UTC" } : { quietFrom: null, quietTo: null, quietZone: null } });
  refresh();
  return { ok: on ? "Saved: the phone stays quiet in those hours." : "Quiet hours are off." };
}

/**
 * A tip to a news outlet (lib/accounts/tips.ts), signed in or not. Who sent it is used only to slow a flood, in memory,
 * and never kept with it.
 */
export async function sendTipAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await getViewer();
  const who = viewer?.id ?? addressKey(await headers());
  if (who && !allowed("tip", who)) return { error: RULES.tip.say };
  try {
    await sendTip(text(form, "outlet"), { body: text(form, "body"), contact: text(form, "contact") });
  } catch (error) {
    if (error instanceof TipError) return { error: error.message };
    throw error;
  }
  return { ok: "Sent. Only the outlet and its editors can read it, and it does not say who sent it." };
}

/** A complaint about a post by someone it concerns (no account needed): its own page says what becomes of it. */
export async function complaintAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const requestHeaders = await headers();
  const viewer = await getViewer();
  // (a flood from one connection, or one account, is slowed: lib/moderation/limits.ts)
  const who = viewer?.id ?? addressKey(requestHeaders);
  if (who && !allowed("complaint", who)) return { error: RULES.complaint.say };
  let id: string;
  try {
    id = await fileComplaint({
      postId: text(form, "postId"),
      kind: text(form, "kind"),
      name: text(form, "name"),
      contact: text(form, "contact"),
      details: text(form, "details"),
      replyText: text(form, "replyText") || null,
      // (a copyright notice's statements: lib/safety/complaints.ts)
      statements: { work: text(form, "work"), address: text(form, "address"), goodFaith: form.has("goodFaith"), accurate: form.has("accurate"), signature: text(form, "signature") },
    });
  } catch (error) {
    if (error instanceof ComplaintError) return { error: error.message };
    throw error;
  }
  redirect(`/complaints/${id}`);
}

/** A reporter's counter-notice, on their own post taken down on a copyright notice (lib/safety/complaints.ts). */
export async function counterNoticeAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Sign in to send a counter-notice." };
  if (!allowed("complaint", viewer.id)) return { error: RULES.complaint.say };
  let id: string;
  try {
    id = await fileCounterNotice(viewer.id, {
      postId: text(form, "postId"),
      name: text(form, "name"),
      details: text(form, "details"),
      statements: { address: text(form, "address"), goodFaith: form.has("goodFaith"), accurate: form.has("accurate"), consent: form.has("consent"), signature: text(form, "signature") },
    });
  } catch (error) {
    if (error instanceof ComplaintError) return { error: error.message };
    throw error;
  }
  redirect(`/complaints/${id}`);
}

/** A moderator writes down the CyberTipline's number for a child-safety report they made (lib/safety/child-safety.ts). */
export async function childSafetyReportAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Sign in first." };
  try {
    await recordReportNumber({ id: viewer.id, role: viewer.role }, text(form, "reportId"), text(form, "number"));
  } catch (error) {
    if (error instanceof ChildSafetyError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Recorded." };
}

/** A moderator decides a complaint. */
export async function decideComplaintAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/moderation#complaints");
  try {
    await decideComplaint(viewer.id, text(form, "complaintId"), {
      done: text(form, "outcome") === "done",
      decision: text(form, "decision"),
      cover: form.has("cover"),
      askBlur: form.has("askBlur"),
      publishReply: form.has("publishReply"),
    });
  } catch (error) {
    if (error instanceof ComplaintError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Decided." };
}

/** Ends one sign-in of theirs (Settings, Safety: lib/safety/sessions.ts). Ending the one in use signs them out here. */
/** A moderator decides whether two files are the same footage, or undoes that (lib/media/near-copies.ts). */
export async function decideNearCopyAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/moderation#copies");
  await decideNearCopy(viewer.id, text(form, "id"), text(form, "same") === "yes");
  refresh();
}

export async function endSignInAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/settings#settings-safety");
  await endSignIn(viewer.id, text(form, "mark"));
  refresh();
}

// ---------------------------------------------------------------- co-authors (lib/posts/collaborators.ts)

/** Its author asks someone, by username, to be a co-author of their post. */
export async function inviteCollaboratorAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  try {
    take("settings", viewer.id);
    await inviteCollaborator(viewer.id, postId, text(form, "username"));
  } catch (error) {
    if (error instanceof CollabError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "Asked. It says they are a co-author once they accept." };
}

/** The person asked accepts being a co-author (`accept`: "yes"), or declines. */
export async function answerInvitationAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  await answerInvitation(viewer.id, postId, text(form, "accept") === "yes").catch((error: unknown) => {
    if (!(error instanceof CollabError)) throw error;
  });
  refresh();
}

/** A co-author leaves a post, or its author takes one off (`userId`). */
export async function removeCollaboratorAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  await removeCollaborator(viewer.id, postId, text(form, "userId") || viewer.id).catch((error: unknown) => {
    if (!(error instanceof CollabError)) throw error;
  });
  refresh();
}

// ---------------------------------------------------------------- communities (lib/social)

/** Starts a community, and opens its page. */
export async function startCommunityAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/communities");
  let slug: string;
  try {
    slug = await startCommunity(viewer.id, { name: text(form, "name"), about: text(form, "about"), place: text(form, "place") });
  } catch (error) {
    if (error instanceof CommunityError) return { error: error.message };
    throw error;
  }
  redirect(`/c/${slug}`);
}

/** Joins a community, or leaves it (`join`: "yes" or "no"). */
export async function joinCommunityAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn(text(form, "returnTo") || "/communities");
  await joinCommunity(viewer.id, text(form, "communityId"), text(form, "join") === "yes").catch((error: unknown) => {
    if (!(error instanceof CommunityError)) throw error;
  });
  refresh();
}

/** Takes a post out of its community: an admin, or its author. It stays up. */
export async function takeOutOfCommunityAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/communities");
  await takeOutOfCommunity(viewer.id, text(form, "postId")).catch((error: unknown) => {
    if (!(error instanceof CommunityError)) throw error;
  });
  refresh();
}

/** An admin takes a member out, or makes them an admin (`to`: "out" or "admin"). */
export async function manageMemberAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn("/communities");
  await manageMember(viewer.id, text(form, "communityId"), text(form, "userId"), text(form, "to") === "admin" ? "admin" : "out").catch((error: unknown) => {
    if (!(error instanceof CommunityError)) throw error;
  });
  refresh();
}

/** Lets people who have one's email address find one, or stops it (lib/social/find.ts). */
export async function findableAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-privacy");
  try {
    take("settings", viewer.id);
  } catch (error) {
    return { error: (error as Error).message };
  }
  await setFindable(viewer.id, form.has("findable"));
  refresh();
  return { ok: "Saved." };
}

// ---------------------------------------------------------------- discovery and integrity

/** "Not interested": left out of one's feeds from now on (`on`: false takes it back). */
export async function notInterestedAction(postId: string, on = true): Promise<void> {
  const viewer = await viewerOrSignIn("/");
  await setNotInterested(viewer.id, String(postId), on);
  refresh();
}

/** Clears everything one said one is not interested in. */
export async function resetNotInterestedAction(): Promise<void> {
  const viewer = await viewerOrSignIn("/settings#settings-feed");
  await resetNotInterested(viewer.id);
  refresh();
}

/** The hour one's daily briefing comes, in one's own time, or none. */
export async function briefingAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/settings#settings-notifications");
  try {
    take("settings", viewer.id);
  } catch (error) {
    return { error: (error as Error).message };
  }
  const asked = text(form, "briefingHour");
  const hour = Number(asked);
  const on = asked !== "" && Number.isInteger(hour) && hour >= 0 && hour <= 23;
  // (by email too, for someone who asked: never without a briefing to send)
  const byEmail = on && form.get("briefingEmail") === "on";
  await db.user.update({ where: { id: viewer.id }, data: on ? { briefingHour: hour, briefingZone: text(form, "briefingZone").slice(0, 64) || "UTC", briefingEmail: byEmail } : { briefingHour: null, briefingZone: null, briefingEmail: false } });
  refresh();
  return { ok: on ? (byEmail ? "Saved: it comes at that hour each day, here and by email." : "Saved: it comes at that hour each day.") : "No daily briefing." };
}

/** A moderator takes a community note away. */
export async function removeNoteAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn(`/post/${text(form, "postId")}`);
  if (viewer.role !== "MODERATOR" && viewer.role !== "ADMIN") return;
  await removeCommunityNote(text(form, "noteId"));
  refresh();
}

// ---------------------------------------------------------------- community and wellbeing

/** Slows a post's discussion, or stops (`seconds`: empty). */
export async function slowModeAction(form: FormData): Promise<void> {
  const postId = text(form, "postId");
  const viewer = await viewerOrSignIn(`/post/${postId}`);
  const asked = Number(text(form, "seconds"));
  await setSlowMode(viewer.id, postId, asked > 0 ? asked : null).catch((error: unknown) => {
    if (!(error instanceof SlowModeError)) throw error;
  });
  refresh();
}

/** A curator puts an event in memorial mode, or takes it out. */
export async function memorialAction(form: FormData): Promise<void> {
  const id = text(form, "incidentId");
  await onEvent(`/events/${id}`, (viewerId) => setMemorial(viewerId, id, text(form, "memorial") === "yes"), "");
}

/** Watches a place, or stops (`watch`: "yes" or "no"). */
export async function watchPlaceAction(form: FormData): Promise<void> {
  const viewer = await viewerOrSignIn(text(form, "returnTo") || "/discover");
  await watchPlace(viewer.id, text(form, "locationId"), text(form, "watch") === "yes");
  refresh();
}

/** Sets the check-in timer. */
export async function startCheckInAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/you");
  try {
    take("settings", viewer.id);
    await startCheckIn(viewer.id, Number(text(form, "minutes")), text(form, "note"));
  } catch (error) {
    if (error instanceof SafetyError || error instanceof LimitError) return { error: error.message };
    throw error;
  }
  refresh();
  return { ok: "The timer is set. Check in before it runs out." };
}

/** Checks in: the timer stops, and nobody is told. */
export async function checkInAction(): Promise<void> {
  const viewer = await viewerOrSignIn("/you");
  await checkIn(viewer.id);
  refresh();
}

/** "What's happening?": a question to the people near a place (lib/posts/create.ts tells them). */
export async function askAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await viewerOrSignIn("/requests");
  const question = text(form, "question");
  let id: string;
  try {
    ({ id } = await createPost(viewer.id, { type: "LOCAL_ISSUE", headline: question, body: text(form, "details") || question, place: text(form, "place"), asking: true, mediaIds: [], links: [], claims: [] }));
  } catch (error) {
    if (error instanceof PostError) return { error: error.message, field: error.field };
    throw error;
  }
  redirect(`/post/${id}`);
}
