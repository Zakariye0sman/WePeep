"use client";

// Writing a post. Three steps on one page, each a thumb-sized action:
//   1. Write it (and add any photo, video or document). On the first screen only the words, the pictures and where;
//      the rest (what kind of post it is, when it happened, a thread, a gathering, a poll, an exact position, who it is
//      posted as and in, and staying anonymous) is under "More options", which says on it what is set (the owner,
//      7 November 2026: "the first screen shows only media, words and Post, as TikTok and Instagram do").
//   2. Mark which sentences are claims, and attach evidence to each.
//   3. Publish.
// A sentence that is not marked is just text. A marked sentence gets a badge, and the evidence attached to it is what
// carries the post into the wide feeds.
//
// A post of one's own can ask a question with two to four answers (a poll: lib/posts/polls.ts), and can quote another post
// (/new?quote=<post>: shown inside it).
//
// With no connection (lib/outbox): a file that cannot be sent is kept on the device, and so is the post when it is
// published; both are sent as soon as there is a connection. A report written on the "You're offline" page, or one
// the site would not take, is opened here again by /new?draft=<its id>.
import { GuessedHint, PlaceInput, useGuessedPlace } from "@/components/places/place-input";
import { CrisisHelp } from "@/components/safety/crisis-help";
import { mayNeedHelp } from "@/lib/safety/crisis";
import { CrossMark } from "@/components/shell/marks";
import { AskingPeeper } from "@/components/peeper/asking-peeper";
import { useT } from "@/components/shell/language";
import { translate, type Words } from "@/lib/site/i18n";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useTransition } from "react";

import { EvidenceRows, newRow, rowAsInput, type EvidenceRow } from "@/components/composer/evidence-rows";
import { FaceBlur } from "@/components/composer/face-blur";
import { FileRow } from "@/components/composer/file-row";
import { ACCEPTED_FILES, UploadError, describeUpload, uploadFile, uploadStatus, type BlurArea, type Uploaded } from "@/components/composer/upload";
import { VideoBlur } from "@/components/composer/video-blur";
import { VideoTrimmer } from "@/components/media/video-trimmer";
import { Chevron } from "@/components/shell/row-icon";
import { useMentions } from "@/components/posts/mentions";
import { OutboxReceipt, useOutbox } from "@/components/composer/outbox";
import type { EvidenceType } from "@/lib/claims/status";
import { PLACE_DELAYS, PLACE_DELAY_WORDS, type PlaceDelay } from "@/lib/posts/anonymous";
import type { PostAppeal } from "@/lib/posts/appeal-words";
import { rethinkFor } from "@/lib/posts/rethink";
import { editHref, mine, newClientId, titleOf, type OutboxFile } from "@/lib/outbox/logic";
import { EVENT_PLACE_MAX } from "@/lib/posts/event-rules";
import { POLL_DAYS, POLL_OPTION_MAX, POLL_OPTIONS_MAX, POLL_OPTIONS_MIN } from "@/lib/posts/poll-rules";
import { submitPost } from "@/lib/outbox/send";
import { askToKeep, getItem, kickOutbox, putItem, removeItem } from "@/lib/outbox/store";
import { LIMITS, REPLY_TYPE, THREAD_PARTS_MAX, type PostType } from "@/lib/posts/input";
import { STANCE_MEANING, type Stance } from "@/lib/posts/labels";
import { splitSentences } from "@/lib/site/text";
import { clock, type VideoEdits } from "@/lib/media/video-edits";
import { spotNameAction } from "@/app/actions";

type Attached = Uploaded & { name: string; blurred: boolean; video?: VideoEdits | null; altText?: string | null };

/** English, for whatever asks for these words without the page's. */
const english: Words = (phrase, values) => translate("en", phrase, values);

/** What was asked of a file, in words ("faces blurred, trimmed"), and the same while the site is doing it. */
const asked = (file: { blurred: boolean; video?: VideoEdits | null }, t: Words = english) => [file.blurred ? t("faces blurred") : "", file.video?.trim ? t("trimmed") : "", file.video?.mute ? t("without sound") : ""].filter(Boolean).join(", ");
function doing(file: { blurred: boolean; video?: VideoEdits | null }, t: Words = english): string {
  const words = [file.blurred ? t("blurring faces") : "", file.video?.trim ? t("trimming") : "", file.video?.mute ? t("taking off the sound") : ""].filter(Boolean);
  return words.length > 1 ? t("{some} and {last}", { some: words.slice(0, -1).join(", "), last: words[words.length - 1] }) : (words[0] ?? t("making it ready"));
}
/** A trim, in words: "Keeps 0:12 – 0:52, without sound". */
const trimWords = (edits: VideoEdits, t: Words = english) => (edits.trim ? `${t("Keeps {from} – {to}", { from: clock(edits.trim.start), to: clock(edits.trim.end) })}${edits.mute ? t(", without sound") : ""}` : t("Without sound"));

/** A post as it is sent, and as it is kept on the device when it cannot be. */
type StoredEvidence = { type: EvidenceType; url?: string; mediaId?: string; linkedPostId?: string; title?: string; note?: string };
type StoredPost = {
  type: PostType | typeof REPLY_TYPE;
  /** Firsthand, analysis or opinion (lib/posts/labels.ts): said on the post. A reply is not asked. */
  stance?: Stance;
  /** The event it is a report of (lib/events). */
  incidentId?: string;
  headline?: string;
  body: string;
  eventAt?: string;
  place?: string;
  precise?: { latitude: number; longitude: number };
  parentId?: string;
  challenge?: { claimId: string; explanation: string; evidence: StoredEvidence[] };
  mediaIds: string[];
  links: { url: string; title: string }[];
  claims: { start: number; end: number; evidence: StoredEvidence[] }[];
  poll?: { options: string[]; days: number };
  quoteOfId?: string;
  sensitive?: boolean;
  aiMade?: boolean;
  event?: { startsAt: string; endsAt?: string; place: string };
  /** As "Anonymous source", and when its place is shown (lib/posts/anonymous.ts). */
  anonymous?: boolean;
  /** Written for a news outlet whose team the writer is on (lib/accounts/teams.ts). */
  team?: string;
  placeDelay?: PlaceDelay;
  /** The community it is posted in (lib/social/communities.ts). */
  communityId?: string;
  /** A lost or found pet, or a missing person (lib/posts/appeals.ts). */
  appeal?: PostAppeal;
  /** The rest of a thread written before it is posted: each a part after the post, in order (lib/posts/create.ts). */
  parts?: string[];
};

type PollDays = (typeof POLL_DAYS)[number];
const DAYS_LABEL: Record<PollDays, string> = { 1: "1 day", 3: "3 days", 7: "1 week" };

/** Which face-blur step a file is offered, if any. */
const blurKind = (file: File): "photo" | "video" | "other" =>
  file.type.startsWith("image/") && file.type !== "image/gif" ? "photo" : file.type.startsWith("video/") || /\.(mp4|m4v|mov|webm)$/i.test(file.name) ? "video" : "other";

/** A time as the "when did it happen" field holds it: the device's own time, to the minute. */
function asLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** A time from the "when" fields (the device's own time) as the site takes it; as it was when it is not a time. */
function asInstant(local: string): string {
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? local : date.toISOString();
}

/** Evidence as it was stored, back as a row of the form. */
const asRow = (evidence: StoredEvidence, origin: string): EvidenceRow =>
  newRow({
    type: evidence.type,
    url: evidence.url ?? (evidence.linkedPostId ? `${origin}/post/${evidence.linkedPostId}` : ""),
    title: evidence.title ?? "",
    note: evidence.note ?? "",
    media: evidence.mediaId ? { id: evidence.mediaId, name: "A file already uploaded" } : null,
  });

export type ComposerProps = {
  initialType: PostType;
  /** The post being answered, when this is a reply. */
  /** `thread`: the writer's own post, or the latest part of their thread, which this continues (lib/posts/threads.ts). */
  replyTo: { id: string; summary: string; thread?: boolean } | null;
  /** The claim being challenged, when this reply is a challenge. */
  challenge: { claimId: string; text: string } | null;
  places: string[];
  homePlace: string | null;
  /** The place was given by the page (a spot held on the map, an event's place), not the person's own: it is not guessed
   *  over with the town the phone is in. */
  placeGiven?: boolean;
  /** A news article the post is about (a link shared into the app from another one): offered as evidence for each claim. */
  about: { url: string; title: string } | null;
  /** Who is writing: what they keep on this device is kept under their name, and sent only by them. */
  viewerId: string;
  /** The post this one quotes (/new?quote=<post>). */
  quote?: { id: string; summary: string; by: string } | null;
  /** The event it is a report of (/new?incident=<event>, "Add your report" on an event's page: lib/events). */
  incident?: { id: string; title: string } | null;
  /** The writer's own defaults for protecting themselves (Settings, Safety): posting anonymously, the place's delay. */
  safety?: { anonymous: boolean; placeDelay: PlaceDelay };
  /** The communities the writer is in, to post in one; and the one it starts in (/new?community=<id>). */
  communities?: { id: string; name: string }[];
  /** The outlets the writer can write for: an editor publishes as it, a reporter's goes to its editors. */
  teams?: { id: string; name: string; role: "EDITOR" | "REPORTER" }[];
  community?: string | null;
  /** The writer's account is an official one (User.officialAs): it may post a missing-person appeal. */
  official?: boolean;
};

/** How long a post waits, once Publish is pressed, for an Undo: nothing reaches the site meanwhile. */
const UNDO_SECONDS = 5;

/** What a post the site refused may be faulted for that is on the first screen: anything else opens "More options". */
const SHOWN_FIELDS = new Set(["headline", "body", "media", "place", "claims", "challenge", "explanation", "publishAt"]);

/**
 * What a post is, asked once (the owner, 6 November 2026: it was asked three ways, as a type, a stance and an appeal).
 * Each answer is a type, a stance and an appeal as the site keeps them (lib/posts/input.ts); footage is not asked: a
 * report with a photo or a video and no headline is footage.
 */
const KINDS = ["report", "issue", "analysis", "opinion", "lost", "found", "missing"] as const;
type Kind = (typeof KINDS)[number];
const KIND_WORDS: Record<Kind, string> = { report: "A report", issue: "A local issue", analysis: "Analysis", opinion: "Opinion", lost: "A lost pet", found: "A pet found", missing: "A missing person" };
const KIND_HELP: Record<Kind, string> = {
  report: "Something you saw or found out: say what happened, where and when. A photo or a video with no headline is footage.",
  issue: "Something in your town or neighbourhood that people there should know about.",
  analysis: STANCE_MEANING.ANALYSIS,
  opinion: STANCE_MEANING.OPINION,
  lost: "An appeal: marked as one wherever it is shown, until you say the pet is home.",
  found: "An appeal: marked as one wherever it is shown, until you say it is back with its owner.",
  missing: "An official appeal: marked as one wherever it is shown, until you say the person is found.",
};
const APPEAL_OF: Partial<Record<Kind, PostAppeal>> = { lost: "LOST_PET", found: "FOUND_PET", missing: "MISSING_PERSON" };
/** The answer a post kept as a draft gave, from what it was kept as. */
function kindOf(post: { type?: string; stance?: Stance; appeal?: PostAppeal }): Kind {
  const appealed = (Object.keys(APPEAL_OF) as Kind[]).find((kind) => APPEAL_OF[kind] === post.appeal);
  if (appealed) return appealed;
  if (post.stance === "ANALYSIS") return "analysis";
  if (post.stance === "OPINION") return "opinion";
  return post.type === "LOCAL_ISSUE" ? "issue" : "report";
}

export function Composer({ initialType, replyTo, challenge, places, homePlace, placeGiven = false, about: aboutStory, viewerId, quote: quoting = null, incident = null, safety = { anonymous: false, placeDelay: 0 }, communities = [], community = null, teams = [], official = false }: ComposerProps) {
  const t = useT();
  const router = useRouter();
  const isReply = Boolean(replyTo);
  /** What it is (KINDS): its type, its stance and any appeal follow from it, below. */
  const [kind, setKind] = useState<Kind>(kindOf({ type: initialType }));
  const [headline, setHeadline] = useState("");
  const [body, setBody] = useState("");
  const mention = useMentions(body, setBody);   // (suggestions after an "@": components/posts/mentions.tsx)
  const [step, setStep] = useState<"write" | "claims">("write");
  /** "More options" open: what the first screen leaves out (the owner, 7 November 2026). */
  const [moreOpen, setMoreOpen] = useState(false);
  /** Marked claims, by the sentence's own words; each with its evidence. */
  const [marked, setMarked] = useState<Record<string, EvidenceRow[]>>({});
  const [place, setPlace] = useState(homePlace ?? "");
  // (where it happened, guessed from where the phone is now: components/places/place-input.tsx)
  const { guessed, keep: keepPlace } = useGuessedPlace(setPlace, homePlace, isReply || placeGiven);
  const [eventAt, setEventAt] = useState("");
  const [exact, setExact] = useState<{ latitude: number; longitude: number } | null>(null);
  const [exactProblem, setExactProblem] = useState<string | null>(null);
  /** The exact position in words, for the position it was looked up for (null words: none could be found). */
  const [spot, setSpot] = useState<{ at: string; words: string | null } | null>(null);
  const [media, setMedia] = useState<Attached[]>([]);
  /** A photo or a video picked, waiting at the face-blur step before it is uploaded. */
  const [pending, setPending] = useState<{ file: File; kind: "photo" | "video" } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProblem, setUploadProblem] = useState<string | null>(null);
  const [explanation, setExplanation] = useState("");
  const [counter, setCounter] = useState<EvidenceRow[]>(() => (challenge ? [newRow({ type: "OFFICIAL_RECORD" })] : []));
  const [about, setAbout] = useState(aboutStory);
  const [quote, setQuote] = useState(quoting);
  const [poll, setPoll] = useState<{ options: string[]; days: PollDays } | null>(null);
  /** Its pictures and videos show injury, violence or death: covered until each reader chooses to see them. */
  const [sensitive, setSensitive] = useState(false);
  /** Its pictures or videos were made or changed with AI (lib/posts/credibility.ts): the post says so. */
  const [aiMade, setAiMade] = useState(false);
  /** As "Anonymous source", and how long before its place is shown: the writer's defaults at first (lib/posts/anonymous.ts). */
  const [anonymous, setAnonymous] = useState(safety.anonymous);
  const [placeDelay, setPlaceDelay] = useState<PlaceDelay>(safety.placeDelay);
  /** The community it is posted in, if any. */
  const [inCommunity, setInCommunity] = useState(community && communities.some((one) => one.id === community) ? community : "");
  const joined = useRef(communities);   // (what a draft opened again may be posted in: read once)
  const [team, setTeam] = useState("");
  const onTeams = useRef(teams);
  const mayAppealForPeople = useRef(official);   // (whether a draft's missing-person appeal can be kept: read once)
  const forEditors = teams.find((one) => one.id === team)?.role === "REPORTER";
  const rethought = useRef<string | null>(null);
  /** An event it announces (lib/posts/events.ts): when (the device's own time), until when, where. */
  const [event, setEvent] = useState<{ startsAt: string; endsAt: string; place: string } | null>(null);
  const [result, setResult] = useState<{ error?: string; field?: string }>({});
  const [publishing, startPublishing] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  /** Files that could not be sent for want of a connection: kept here, and with the post when it is published. */
  const [held, setHeld] = useState<OutboxFile[]>([]);
  /** Files of a report written offline, each still to be offered the face-blur step. */
  const [incoming, setIncoming] = useState<File[]>([]);
  /** More photos and videos picked at once, each offered the face-blur step in turn after the one at it. */
  const [picked, setPicked] = useState<File[]>([]);
  /** The rest of a thread, written now, posted after the post as its parts. */
  const [parts, setParts] = useState<string[]>([]);
  /** Seconds left before it is sent, with Undo (the owner, 5 November 2026: "a few seconds to undo after posting"). */
  const [holding, setHolding] = useState<number | null>(null);
  // (what it is kept as, from what it is: footage when there is a photo or a video and no headline; lib/posts/input.ts)
  const appeal: PostAppeal | "" = APPEAL_OF[kind] ?? "";
  const type: PostType | typeof REPLY_TYPE = isReply ? REPLY_TYPE : kind === "issue" || appeal ? "LOCAL_ISSUE" : (media.length || held.length) && !headline.trim() ? "FOOTAGE" : "REPORT";
  /** Whether it is what the reporter saw themselves, an analysis of what others reported, or their opinion. */
  const stance: Stance = kind === "analysis" ? "ANALYSIS" : kind === "opinion" ? "OPINION" : "FIRSTHAND";
  /** The video at the face-blur step: the part to keep and whether its sound goes (chosen in the trimmer, open or not). */
  const [videoEdits, setVideoEdits] = useState<VideoEdits | null>(null);
  const [trimming, setTrimming] = useState(false);
  /** The time it is to be published at, while "Schedule" is chosen (the device's own time); null: published now. */
  const [scheduling, setScheduling] = useState<string | null>(null);
  /** The report on this device being finished here, if this is one, and what it was: a draft, or a post waiting to go. */
  const [draftId, setDraftId] = useState<string | null>(null);
  const [openedFrom, setOpenedFrom] = useState<"draft" | "post" | null>(null);
  /** Published, scheduled or handed to the outbox: nothing more is kept as a draft. */
  const finished = useRef(false);
  /** When what is being written was first kept on this device as a draft. */
  const keptSince = useRef<number | null>(null);
  /** Once the post has been kept on the device instead of published: its id, and whether there was a connection. */
  const [queued, setQueued] = useState<{ id: string; online: boolean } | null>(null);
  /** This post's identifier, made here: sent twice, it is published once. */
  const clientId = useRef("");

  // A report from this device (/new?draft=<id>): written on the offline page, or one the site would not take.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("draft");
    if (!id) return;
    let live = true;
    getItem(id)
      .then((item) => {
        if (!live || !item || item.state === "sent" || !mine(item, viewerId)) return;
        setDraftId(item.id);
        setOpenedFrom(item.kind);
        if (item.kind === "draft") keptSince.current = item.createdAt;
        // (written on the offline page or kept from the camera: what was written, and its files to be offered the face-blur
        // step; a draft the editor kept has all of it, below)
        if (item.kind === "draft" && item.draft && !item.post) {
          setHeadline(item.draft.headline);
          setBody(item.draft.body);
          if (item.draft.place) {
            keepPlace();
            setPlace(item.draft.place);
          }
          // (written where there is no face-blur step: each file is offered it now)
          setIncoming(item.files.map((file) => new File([file.blob], file.name, { type: file.blob.type })));
          return;
        }
        const post = item.post as unknown as StoredPost | null;
        if (!post) return;
        setKind(kindOf({ type: post.type, stance: post.stance, appeal: post.appeal && (post.appeal !== "MISSING_PERSON" || mayAppealForPeople.current) ? post.appeal : undefined }));
        setHeadline(post.headline ?? "");
        setBody(post.body);
        keepPlace();
        setPlace(post.place ?? "");
        setEventAt(post.eventAt ? asLocalInput(post.eventAt) : "");
        setExact(post.precise ?? null);
        setAbout(post.links[0] ?? null);
        const sentencesThen = splitSentences(post.body.trim());
        const claims: Record<string, EvidenceRow[]> = {};
        for (const claim of post.claims) {
          const sentence = sentencesThen.find((candidate) => candidate.start === claim.start);
          if (sentence) claims[sentence.text] = claim.evidence.map((evidence) => asRow(evidence, window.location.origin));
        }
        setMarked(claims);
        if (post.challenge) {
          setExplanation(post.challenge.explanation);
          setCounter(post.challenge.evidence.map((evidence) => asRow(evidence, window.location.origin)));
        }
        const known = new Map((item.draft?.media ?? []).map((file) => [file.id, file]));
        setMedia(
          post.mediaIds.map((mediaId) => {
            const file = known.get(mediaId);
            const kind = file?.kind === "VIDEO" || file?.kind === "DOCUMENT" || file?.kind === "AUDIO" ? file.kind : "IMAGE";
            return { id: mediaId, kind, status: "READY", mimeType: "", url: `/media/${mediaId}`, name: file?.name ?? "A file already uploaded", blurred: false, altText: file?.altText ?? null };
          }),
        );
        // (a file sent but never posted is kept by the site for a day: one gone since the draft was kept is said, and left out)
        if (item.kind === "draft" && post.mediaIds.length) {
          void Promise.all(post.mediaIds.map(async (mediaId) => [mediaId, await uploadStatus(mediaId)] as const)).then((found) => {
            const gone = found.filter(([, status]) => status === "GONE" || status === "FAILED").map(([mediaId]) => mediaId);
            if (!live || gone.length === 0) return;
            setMedia((current) => current.filter((file) => !gone.includes(file.id)));
            setUploadProblem(gone.length === 1 ? "A file you added before is no longer on the site (a file never posted is kept for a day). Add it again." : `${gone.length} files you added before are no longer on the site (a file never posted is kept for a day). Add them again.`);
          });
        }
        if (post.poll) setPoll({ options: post.poll.options, days: (POLL_DAYS as readonly number[]).includes(post.poll.days) ? (post.poll.days as PollDays) : 1 });
        if (post.quoteOfId) setQuote({ id: post.quoteOfId, summary: "The post you were quoting", by: "a post" });
        if (post.sensitive) setSensitive(true);
        if (post.aiMade) setAiMade(true);
        if (post.parts?.length) setParts(post.parts);
        if (typeof post.anonymous === "boolean") setAnonymous(post.anonymous);
        if (post.communityId && joined.current.some((one) => one.id === post.communityId)) setInCommunity(post.communityId);
        if (post.team && onTeams.current.some((one) => one.id === post.team)) setTeam(post.team);
        if (post.placeDelay !== undefined && (PLACE_DELAYS as readonly number[]).includes(post.placeDelay)) setPlaceDelay(post.placeDelay);
        if (post.event) setEvent({ startsAt: asLocalInput(post.event.startsAt), endsAt: post.event.endsAt ? asLocalInput(post.event.endsAt) : "", place: post.event.place });
        // (its files are as the reporter left them, blurred or not: they go with the post when it is published)
        setHeld(item.files.map(({ key, blob, name, blurred, blurAreas, videoEdits: video, altText }) => ({ key, blob, name, blurred, blurAreas, videoEdits: video, altText })));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [viewerId, keepPlace]);

  const text = body.trim();
  const sentences = useMemo(() => splitSentences(text), [text]);
  const claimCount = sentences.filter((sentence) => sentence.text in marked).length;

  function toggle(sentence: string) {
    setMarked((current) => {
      const next = { ...current };
      if (sentence in next) delete next[sentence];
      else next[sentence] = [];
      return next;
    });
  }

  async function send(file: Blob, name: string, blurred: boolean, blurAreas?: BlurArea[], video?: VideoEdits | null) {
    // no connection: the file stays on this device, and is sent with the post when there is one
    // (the same key if it goes on from the outbox: what reached the site of a large file is not sent again)
    const key = newClientId();
    const hold = () => setHeld((current) => [...current, { key, blob: file, name, blurred, blurAreas, ...(video ? { videoEdits: video } : {}) }]);
    setUploadProblem(null);
    if (navigator.onLine === false) return hold();
    setUploading(true);
    try {
      const saved = await uploadFile(file, { name, key, faceBlurApplied: blurred && !blurAreas, blurAreas, videoEdits: video });
      setMedia((current) => [...current, { ...saved, name, blurred, video }]);
    } catch (error) {
      if (error instanceof UploadError && error.kind === "network") hold();
      else setUploadProblem((error as Error).message);
    } finally {
      setUploading(false);
    }
  }

  // The file at the face-blur step: one just picked, or the next of a report written offline.
  const fromDraft = !pending && incoming.length > 0;
  const fromPicked = !pending && !fromDraft && picked.length > 0;
  const reviewing = pending ?? (fromDraft ? { file: incoming[0], kind: blurKind(incoming[0]) } : fromPicked ? { file: picked[0], kind: blurKind(picked[0]) } : null);
  const doneReviewing = () => {
    setVideoEdits(null);
    setTrimming(false);
    if (fromDraft) return setIncoming((current) => current.slice(1));
    if (fromPicked) return setPicked((current) => current.slice(1));
    return setPending(null);
  };

  // a video the site is blurring, trimming or taking the sound off: asked after every few seconds until it is ready (or
  // could not be done)
  const blurring = media.filter((file) => file.status === "PROCESSING").map((file) => file.id).join(" ");
  useEffect(() => {
    if (!blurring) return;
    const timer = setInterval(async () => {
      for (const id of blurring.split(" ")) {
        const status = await uploadStatus(id);
        if (status === "READY") setMedia((current) => current.map((file) => (file.id === id ? { ...file, status: "READY" } : file)));
        if (status === "FAILED" || status === "GONE") {
          setMedia((current) => current.filter((file) => file.id !== id));
          setUploadProblem(
            status === "FAILED"
              ? "That video could not be made ready, so it has been deleted and nothing was published. You can try again, or choose a different video."
              : "That video is no longer on the site. Please add it again.",
          );
        }
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [blurring]);

  // The exact position, once there is one, in words (the street, the neighbourhood, the town), never the numbers.
  useEffect(() => {
    if (!exact) return;
    let live = true;
    const at = `${exact.latitude},${exact.longitude}`;
    spotNameAction(exact.latitude, exact.longitude)
      .then((found) => live && setSpot({ at, words: found.name ?? null }))
      .catch(() => live && setSpot({ at, words: null }));
    return () => {
      live = false;
    };
  }, [exact]);
  // ("" while the words for this position are still being looked up)
  const exactWords = exact && spot?.at === `${exact.latitude},${exact.longitude}` ? spot.words : "";

  function askForPosition() {
    setExactProblem(null);
    if (!("geolocation" in navigator)) return setExactProblem(t("This device cannot give a position."));
    navigator.geolocation.getCurrentPosition(
      (position) => setExact({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      () => setExactProblem(t("The position was not shared. Nothing was stored.")),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  /** The post as it is sent: to be published now, or kept until its time (lib/posts/scheduled.ts). */
  function payloadOf(): StoredPost {
    const origin = window.location.origin;
    const rows = (list: EvidenceRow[]) => list.map((row) => rowAsInput(row, origin)).filter((row) => row !== null);
    // each marked sentence, where it sits in the text as it will be stored
    const seen = new Set<string>();
    const claims = sentences
      .filter((sentence) => sentence.text in marked && !seen.has(sentence.text) && seen.add(sentence.text))
      .map((sentence) => ({ start: sentence.start, end: sentence.end, evidence: rows(marked[sentence.text]) }));
    const happened = eventAt ? new Date(eventAt) : null;
    const payload: StoredPost = {
      type,
      stance: isReply ? undefined : stance,
      incidentId: !isReply && incident ? incident.id : undefined,
      headline: headline.trim() || undefined,
      body: text,
      eventAt: happened && !Number.isNaN(happened.getTime()) ? happened.toISOString() : undefined,
      place: !isReply && place.trim() ? place.trim() : undefined,
      // (never for an anonymous post: the server keeps none either, lib/posts/create.ts)
      precise: !isReply && exact && !(anonymous && !team) ? exact : undefined,
      parentId: replyTo?.id,
      challenge: challenge ? { claimId: challenge.claimId, explanation: explanation.trim(), evidence: rows(counter) } : undefined,
      mediaIds: media.map((file) => file.id),
      links: about && !isReply ? [{ url: about.url, title: about.title }] : [],
      claims,
      poll: poll && !isReply ? { options: poll.options.map((option) => option.trim()).filter(Boolean), days: poll.days } : undefined,
      quoteOfId: quote && !isReply ? quote.id : undefined,
      sensitive: sensitive || undefined,
      aiMade: aiMade || undefined,
      event: event && !isReply ? { startsAt: asInstant(event.startsAt), endsAt: event.endsAt ? asInstant(event.endsAt) : undefined, place: event.place.trim() } : undefined,
      // (a reply follows its thread: lib/posts/create.ts)
      anonymous: isReply ? undefined : !team && anonymous,
      team: !isReply && team ? team : undefined,
      placeDelay: !isReply && place.trim() ? placeDelay : undefined,
      communityId: !isReply && inCommunity ? inCommunity : undefined,
      appeal: !isReply && appeal ? appeal : undefined,
      parts: !isReply && parts.some((part) => part.trim()) ? parts.map((part) => part.trim()).filter(Boolean) : undefined,
    };
    return payload;
  }

  function publish() {
    setResult({});
    // (a moment first, once, in a reply: lib/posts/rethink.ts. It can be posted all the same.)
    const asked = isReply ? rethinkFor(body) : null;
    if (asked && rethought.current !== body) {
      rethought.current = body;
      setResult({ error: `${asked} ${t("Publish again to post it as it is.")}` });
      return;
    }
    // (then a few seconds in which it can still be taken back, before anything reaches the site: Gmail's and X's Undo)
    setHolding(UNDO_SECONDS);
  }
  function sendNow() {
    const payload = payloadOf();
    const id = draftId ?? (clientId.current ||= newClientId());
    finished.current = true;   // (nothing kept as a draft meanwhile; again if it is not published)
    startPublishing(async () => {
      if (held.length === 0) {
        const outcome = await submitPost(id, payload);
        if (outcome.kind === "published") {
          await removeItem(id).catch(() => undefined);   // (published: no longer kept on this device)
          router.push(outcome.url);
          return;
        }
        finished.current = false;
        if (outcome.kind === "refused") {
          setResult({ error: outcome.error, field: outcome.field });
          if (outcome.field && outcome.field !== "claims" && outcome.field !== "challenge") setStep("write");
          if (outcome.field && !SHOWN_FIELDS.has(outcome.field)) setMoreOpen(true);
          return;
        }
        if (outcome.kind === "signed-out") return setResult({ error: keeps ? t("Your sign-in has ended. Sign in again, then publish: what you wrote is kept on this device, in Drafts.") : t("Your sign-in has ended. Copy what you wrote, then sign in again and publish it.") });
        if (outcome.kind === "failed") return setResult({ error: t("That could not be published. Please try again.") });
      }
      // No connection (or files kept for want of one): the post is kept on this device, and sent when there is one.
      finished.current = true;
      try {
        askToKeep();
        await putItem({ id, owner: viewerId, kind: "post", createdAt: Date.now(), post: payload, draft: null, files: held, state: "waiting", problem: null, attempts: 0, nextTryAt: 0, postUrl: null, title: null, sentAt: null });
        setQueued({ id, online: navigator.onLine !== false });
        kickOutbox();
      } catch {
        finished.current = false;
        setResult({ error: t("There is no connection, and the report could not be saved on this device (it may have no room left). Keep this page open and publish when you are back online.") });
      }
    });
  }

  /** Keeps the post to be published at the time chosen (lib/posts/scheduled.ts): online only, with every file sent. */
  function schedule() {
    if (scheduling === null) return;
    setResult({});
    const payload = payloadOf();
    const id = draftId ?? (clientId.current ||= newClientId());
    const at = new Date(scheduling);
    finished.current = true;
    startPublishing(async () => {
      let response: Response;
      try {
        response = await fetch("/api/posts/scheduled", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId: id, post: payload, publishAt: Number.isNaN(at.getTime()) ? scheduling : at.toISOString() }) });
      } catch {
        finished.current = false;
        return setResult({ error: t("There is no connection, and a post can be scheduled only online. Publish it instead: it is sent when there is one.") });
      }
      const data = (await response.json().catch(() => null)) as { url?: string; error?: string; field?: string } | null;
      if (response.ok && data?.url) {
        await removeItem(id).catch(() => undefined);   // (kept on the site now)
        router.push(data.url);
        return;
      }
      finished.current = false;
      if (response.status === 401) return setResult({ error: t("Your sign-in has ended. Sign in again, then schedule it: what you wrote is kept on this device, in Drafts.") });
      setResult({ error: data?.error ?? t("That could not be scheduled. Please try again."), field: data?.field });
      if (data?.field && !["claims", "challenge", "publishAt", "event"].includes(data.field)) setStep("write");
      if (data?.field && !SHOWN_FIELDS.has(data.field)) setMoreOpen(true);
    });
  }

  // A new post is kept on this device as it is written (a second after each change), under "On this device", so
  // that leaving the page loses nothing: not a reply or a challenge, nor a post already waiting to go. Emptied, it is
  // deleted; published or scheduled, it goes.
  const keeps = Boolean(viewerId) && !isReply && !challenge && openedFrom !== "post" && !queued;
  // (a post waiting out its seconds for an Undo is sent when they are up: publish, above)
  const sendWhenDue = useEffectEvent(() => sendNow());
  useEffect(() => {
    if (holding === null) return;
    const timer = setTimeout(() => {
      if (holding > 1) return setHolding(holding - 1);
      setHolding(null);
      sendWhenDue();
    }, 1000);
    return () => clearTimeout(timer);
  }, [holding]);
  const keepDraft = useEffectEvent(() => {
    if (!keeps || finished.current || !viewerId) return;
    const id = draftId ?? (clientId.current ||= newClientId());
    if (!headline.trim() && !body.trim() && media.length === 0 && held.length === 0) {
      if (keptSince.current !== null) void removeItem(id).catch(() => undefined);
      keptSince.current = null;
      return;
    }
    keptSince.current ??= Date.now();
    void putItem({
      id,
      owner: viewerId,
      kind: "draft",
      createdAt: keptSince.current,
      post: payloadOf(),
      draft: { headline: headline.trim(), body: body.trim(), place: place.trim(), editor: true, media: media.map((file) => ({ id: file.id, name: file.name, kind: file.kind, altText: file.altText ?? null })) },
      files: held,
      state: "waiting",
      problem: null,
      attempts: 0,
      nextTryAt: 0,
      postUrl: null,
      title: null,
      sentAt: null,
    }).catch(() => undefined);
  });
  useEffect(() => {
    const timer = setTimeout(() => keepDraft(), 1000);
    return () => clearTimeout(timer);
  }, [headline, body, place, kind, marked, media, held, poll, event, sensitive, aiMade, quote, eventAt, exact, about, anonymous, placeDelay, inCommunity, team, parts]);
  // Opened afresh: the newest draft the editor kept, offered to be finished.
  const items = useOutbox();
  const afresh = keeps && !draftId && !aboutStory && !quoting && !headline && !body && media.length === 0 && held.length === 0;
  const left = afresh && items ? (items.filter((item) => item.kind === "draft" && item.draft?.editor && item.state !== "sent" && mine(item, viewerId)).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null) : null;

  const canSchedule = !isReply && !challenge && held.length === 0;
  // (what "More options" holds, said on it while it is shut: the kind of post, and whatever is not as it starts)
  const happenedAt = eventAt ? new Date(eventAt) : null;
  const optionsSaid = [
    t(KIND_WORDS[kind]),
    happenedAt && !Number.isNaN(happenedAt.getTime()) ? t("Happened {when}", { when: happenedAt.toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) }) : null,
    parts.length ? t("A thread of {count}", { count: parts.length + 1 }) : null,
    event ? t("A gathering") : null,
    poll ? t("A poll") : null,
    exact && !(anonymous && !team) ? t("Exact position shared") : null,
    team ? t("As @{name}", { name: teams.find((one) => one.id === team)?.name ?? "" }) : null,
    !team && inCommunity ? t("In {community}", { community: communities.find((one) => one.id === inCommunity)?.name ?? t("a community") }) : null,
    anonymous && !team ? t("Anonymous source") : null,
    placeDelay && place.trim() ? t("Where shown {when}", { when: t(PLACE_DELAY_WORDS[placeDelay]).toLowerCase() }) : null,
  ].filter(Boolean).join(" · ");
  const canContinue = text.length > 0 && !uploading && !reviewing && !blurring && (!challenge || explanation.trim().length > 0);

  if (queued) return <OutboxReceipt id={queued.id} sendingNow={queued.online} />;

  return (
    <div className="max-w-2xl">
      {left ? (
        <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-surface p-3 text-sm" role="status" data-draft-offer>
          <span className="min-w-0 flex-1">{t("You were writing “{title}”.", { title: titleOf(left) })}</span>
          {/* (a page of its own: the editor reads a draft as it opens) */}
          <a href={editHref(left)} className="link font-semibold">{t("Continue it")}</a>
        </p>
      ) : null}
      {draftId ? (
        <p className="mb-3 rounded-2xl bg-surface p-3 text-sm" role="status">
          {t("This report was saved on this device. Check it over, then publish it: once it is published it is no longer kept here.")}
        </p>
      ) : null}
      {replyTo ? (
        <p className="rounded-2xl bg-surface p-3 text-sm">
          {replyTo.thread ? t("Continuing") : t("Replying to")}: <strong>{replyTo.summary}</strong>
        </p>
      ) : null}
      {challenge ? (
        <p className="mt-3 rounded-2xl bg-surface p-3 text-sm">
          {t("You are challenging this claim:")} <q className="font-display text-base">{challenge.text}</q>
        </p>
      ) : null}

      {about ? (
        <p className="mt-3 rounded-2xl bg-surface p-3 text-sm">
          {t("About the news story:")} <strong>{about.title}</strong>{t(". It will be linked from your post.")}{" "}
          <button type="button" className="button button-small button-quiet" onClick={() => setAbout(null)}>{t("Remove")}</button>
        </p>
      ) : null}

      <ol className="sr-only" aria-label={t("Steps")} data-composer>
        <li className={step === "write" ? "text-ink" : "text-ink-soft"} aria-current={step === "write" ? "step" : undefined}>{t("1. Write")}</li>
        <li aria-hidden="true" className="text-ink-soft">→</li>
        <li className={step === "claims" ? "text-ink" : "text-ink-soft"} aria-current={step === "claims" ? "step" : undefined}>{t("2. Mark claims and add evidence")}</li>
      </ol>

      {step === "write" ? (
        <div className="mt-2 space-y-4">
          {!isReply ? (
            <div>
              <label htmlFor="headline" className="sr-only">{type === "REPORT" || type === "LOCAL_ISSUE" ? t("Headline") : t("Headline (optional)")}</label>
              <input id="headline" className="field-plain text-xl font-bold" placeholder={type === "REPORT" || type === "LOCAL_ISSUE" ? t("Headline") : t("Headline (optional)")} maxLength={LIMITS.headline} value={headline} onChange={(event) => setHeadline(event.target.value)} aria-invalid={result.field === "headline" || undefined} />
            </div>
          ) : null}

          <div>
            <label htmlFor="body" className="sr-only">{isReply ? (replyTo?.thread ? t("What comes next") : t("Your reply")) : type === "FOOTAGE" ? t("What does it show?") : t("What happened?")}</label>
            <div className="relative">
              <textarea id="body" className="field-plain text-lg leading-snug" rows={6} placeholder={isReply ? (replyTo?.thread ? t("What comes next?") : t("Write your reply")) : type === "FOOTAGE" ? t("What does it show? Write in full sentences.") : t("What happened? Write in full sentences.")} maxLength={LIMITS.body} value={body} {...mention.field} aria-invalid={result.field === "body" || undefined} />
              {mention.list}
            </div>
            {/* (what is being written may be about thinking of suicide or of hurting oneself: the help line, plainly) */}
            {mayNeedHelp(`${headline} ${body}`) ? <div className="mt-3"><CrisisHelp t={t} /></div> : null}
          </div>

          {challenge ? (
            <div>
              <label htmlFor="explanation" className="label">{t("What does your evidence show, and why does that contradict the claim?")}</label>
              <textarea id="explanation" className="field" rows={3} maxLength={LIMITS.note} value={explanation} onChange={(event) => setExplanation(event.target.value)} />
            </div>
          ) : null}

          <fieldset>
            <legend className="label">{type === "FOOTAGE" && !isReply ? t("Photos, video, documents") : t("Photos, video, documents (optional)")}</legend>
            {media.length || held.length ? (
              <ul className="mb-2 space-y-1 text-sm">
                {media.map((file) => (
                  <FileRow
                    key={file.id}
                    name={file.name}
                    status={file.status === "PROCESSING" ? t(" ({doing}: this takes a minute or two, and you can keep writing)", { doing: doing(file, t) }) : asked(file, t) ? ` (${asked(file, t)})` : ""}
                    description={file.altText}
                    describable={file.kind === "IMAGE" || file.kind === "VIDEO"}
                    onDescribe={async (text) => {
                      const problem = await describeUpload(file.id, text);
                      if (!problem) setMedia((current) => current.map((other) => (other.id === file.id ? { ...other, altText: text || null } : other)));
                      return problem;
                    }}
                    onRemove={() => setMedia((current) => current.filter((other) => other.id !== file.id))}
                  />
                ))}
                {held.map((file) => (
                  <FileRow
                    key={file.key}
                    held
                    name={file.name}
                    status={t(" (kept on this device{asked}: it is sent with the report)", { asked: asked({ blurred: file.blurred, video: file.videoEdits }, t) ? `, ${asked({ blurred: file.blurred, video: file.videoEdits }, t)}` : "" })}
                    description={file.altText}
                    describable={/^(image|video)\//.test(file.blob.type)}
                    onDescribe={async (text) => {
                      setHeld((current) => current.map((other) => (other.key === file.key ? { ...other, altText: text || undefined } : other)));
                      return null;
                    }}
                    onRemove={() => setHeld((current) => current.filter((other) => other.key !== file.key))}
                  />
                ))}
              </ul>
            ) : null}
            {reviewing ? (
              <div className="space-y-2">
                {fromDraft ? (
                  <p className="text-sm font-semibold">
                    {t("From the report you wrote offline: {name}", { name: reviewing.file.name })}
                    {incoming.length > 1 ? t(" ({count} more after this)", { count: incoming.length - 1 }) : ""}
                  </p>
                ) : picked.length > (fromPicked ? 1 : 0) ? (
                  <p className="text-sm font-semibold" data-picked>{reviewing.file.name}{t(" ({count} more after this)", { count: picked.length - (fromPicked ? 1 : 0) })}</p>
                ) : null}
                {reviewing.kind === "photo" ? (
                  <FaceBlur
                    file={reviewing.file}
                    onDone={(blurred) => {
                      const name = reviewing.file.name;
                      doneReviewing();
                      void send(blurred, name, true);
                    }}
                    onCancel={doneReviewing}
                  />
                ) : reviewing.kind === "video" ? (
                  <>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-trim>
                      {videoEdits ? <span className="text-sm font-semibold">{trimWords(videoEdits, t)}</span> : null}
                      <button type="button" className="button button-small" onClick={() => setTrimming(true)}>
                        <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" /></svg>
                        {videoEdits ? t("Change") : t("Trim or take off the sound")}
                      </button>
                    </div>
                    {trimming ? <VideoTrimmer video={reviewing.file} start={videoEdits} onDone={(edits) => { setVideoEdits(edits); setTrimming(false); }} onCancel={() => setTrimming(false)} /> : null}
                    <VideoBlur
                      file={reviewing.file}
                      within={videoEdits?.trim ?? null}
                      onDone={(areas) => {
                        const { file } = reviewing;
                        const video = videoEdits;
                        doneReviewing();
                        void send(file, file.name, true, areas, video);
                      }}
                      onCancel={doneReviewing}
                    />
                  </>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => {
                      const { file, kind } = reviewing;
                      const video = kind === "video" ? videoEdits : null;
                      doneReviewing();
                      void send(file, file.name, false, undefined, video);
                    }}
                  >
                    {reviewing.kind === "other" ? t("Add this file") : t("Upload without blurring")}
                  </button>
                  {reviewing.kind === "other" ? <button type="button" className="button button-small" onClick={doneReviewing}>{t("Leave it out")}</button> : null}
                </div>
              </div>
            ) : (
              <button type="button" className="button" onClick={() => picker.current?.click()} disabled={uploading || media.length + held.length >= LIMITS.media}>
                {uploading ? t("Uploading…") : t("Add a photo, video or PDF")}
              </button>
            )}
            <input
              ref={picker}
              type="file"
              multiple
              accept={ACCEPTED_FILES}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const chosen = [...(event.target.files ?? [])];
                event.target.value = "";
                if (chosen.length === 0) return;
                setUploadProblem(null);
                // (several at once, as Instagram and X take them, up to what a post holds)
                const room = LIMITS.media - media.length - held.length - (reviewing ? 1 : 0) - picked.length;
                const taken = chosen.slice(0, Math.max(0, room));
                if (taken.length < chosen.length) setUploadProblem(taken.length ? t("A post holds {max} files: the first {count} were added.", { max: LIMITS.media, count: taken.length }) : t("A post holds {max} files: it has them already.", { max: LIMITS.media }));
                // a photo or a video is offered the face-blur step first, one after another; a document is uploaded at once
                const documents = taken.filter((file) => blurKind(file) === "other");
                const shown = taken.filter((file) => blurKind(file) !== "other");
                void (async () => {
                  for (const file of documents) await send(file, file.name, false);
                })();
                if (shown.length === 0) return;
                const first = shown[0];
                const kind = blurKind(first);
                if (!reviewing && kind !== "other") {
                  setPending({ file: first, kind });
                  setPicked((current) => [...current, ...shown.slice(1)]);
                } else setPicked((current) => [...current, ...shown]);
              }}
            />
            {uploadProblem ? <p role="alert" className="error mt-2">{uploadProblem}</p> : null}
            {media.length || held.length ? (
              <label className="mt-3 flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={sensitive} onChange={(event) => setSensitive(event.target.checked)} />
                <span>{t("It shows injury, violence or death")} <span className="block text-sm text-ink-soft">{t("Covered until each person chooses to see it.")}</span></span>
              </label>
            ) : null}
            {media.length || held.length ? (
              <label className="mt-3 flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={aiMade} onChange={(event) => setAiMade(event.target.checked)} />
                <span>{t("Made or changed with AI")} <span className="block text-sm text-ink-soft">{t("The post says so wherever it is shown.")}</span></span>
              </label>
            ) : null}
            <p className="hint mt-2">{t("Location, time and device details are removed from every file before it is published. You can blur faces in a photo or a video, and trim a video, before it is published.")}</p>
          </fieldset>

          {/* (from an event's page: the report joins it) */}
          {incident && !isReply ? (
            <p className="rounded-2xl bg-surface p-3 text-sm" data-incident={incident.id}>
              {t("A report of the event")} <strong>{incident.title}</strong>{t(": it is added to its page.")}
            </p>
          ) : null}

          {quote && !isReply ? (
            <div className="rounded-2xl bg-surface p-3 text-sm" data-quoting={quote.id}>
              <p className="font-semibold">{t("Quoting {who}", { who: quote.by })}</p>
              <p className="mt-1 text-ink-soft">{quote.summary}</p>
              <button type="button" className="button button-small button-quiet mt-1" onClick={() => setQuote(null)}>{t("Take the quote out")}</button>
            </div>
          ) : null}

          {/* (where, on the first screen with the words and the pictures: filled in with the writer's own place to begin with,
              and said on every report. Everything else is under "More options" since 7 November 2026, the owner: "the first
              screen shows only media, words and Post, as TikTok and Instagram do") */}
          {!isReply ? (
            <div>
              <label htmlFor="place" className="label">{type === "LOCAL_ISSUE" ? t("Where? (town, city or neighbourhood)") : t("Where? (town, city or neighbourhood, optional)")}</label>
              <PlaceInput id="place" value={place} onChange={(next) => { keepPlace(); setPlace(next); }} fallback={places} invalid={result.field === "place"} />
              {guessed ? <GuessedHint /> : null}
            </div>
          ) : null}

          {!isReply ? (
            <details className="group border-t border-rule" open={moreOpen} onToggle={(toggled) => setMoreOpen(toggled.currentTarget.open)} data-more-options>
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t("More options")}</span>
                  <span className="block truncate text-sm text-ink-soft" data-options-said>{optionsSaid}</span>
                </span>
                <Chevron className="shrink-0 transition-transform group-open:rotate-90" />
              </summary>
              <div className="space-y-4 pb-2 pt-1">
                {/* (what it is, asked once: its kind, whether it is the writer's own view, and any appeal; said on the post, beside its
                    label, so readers know a report from commentary and a personal view) */}
                <fieldset data-kind>
                  <legend className="label">{t("What is it?")}</legend>
                  <div className="flex flex-wrap gap-2">
                    {KINDS.filter((one) => one !== "missing" || official).map((one) => (
                      <button key={one} type="button" className="button button-small" aria-pressed={kind === one} onClick={() => setKind(one)}>
                        {t(KIND_WORDS[one])}
                      </button>
                    ))}
                  </div>
                  <p className="hint mt-2">{t(KIND_HELP[kind])}</p>
                </fieldset>

                <div>
                  <label htmlFor="eventAt" className="label">{t("When did it happen? (optional)")}</label>
                  <input id="eventAt" type="datetime-local" className="field" value={eventAt} onChange={(event) => setEventAt(event.target.value)} aria-invalid={result.field === "eventAt" || undefined} />
                </div>

                {/* (a whole thread written before it is posted, as X, Threads and Bluesky have it: each part after the post) */}
                <div className="space-y-2" data-thread-parts>
                  {parts.map((part, index) => (
                    <div key={index} className="rounded-2xl border border-rule p-2">
                      <div className="flex items-center justify-between">
                        <label htmlFor={`part-${index}`} className="text-sm font-semibold text-ink-soft">{t("Part {number}", { number: index + 2 })}</label>
                        <button type="button" className="button button-small button-quiet" onClick={() => setParts((current) => current.filter((_, at) => at !== index))}>{t("Take it out")}</button>
                      </div>
                      <textarea id={`part-${index}`} className="field-plain" rows={3} maxLength={LIMITS.body} value={part} onChange={(event) => setParts((current) => current.map((one, at) => (at === index ? event.target.value : one)))} />
                    </div>
                  ))}
                  {parts.length < THREAD_PARTS_MAX ? (
                    <button type="button" className="button button-small" onClick={() => setParts((current) => [...current, ""])}>
                      {parts.length ? t("Add another part") : t("Add a part: make it a thread")}
                    </button>
                  ) : null}
                </div>

                {event ? (
                  <fieldset className="rounded-2xl bg-surface p-3" aria-invalid={result.field === "event" || undefined}>
                    <legend className="label px-1">{t("Gathering")}</legend>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm">
                        {t("Starts")}
                        <input type="datetime-local" className="field mt-1" value={event.startsAt} onChange={(change) => setEvent({ ...event, startsAt: change.target.value })} />
                      </label>
                      <label className="block text-sm">
                        {t("Ends (optional)")}
                        <input type="datetime-local" className="field mt-1" value={event.endsAt} onChange={(change) => setEvent({ ...event, endsAt: change.target.value })} />
                      </label>
                    </div>
                    <label className="mt-3 block text-sm">
                      {t("Where")}
                      <input className="field mt-1" maxLength={EVENT_PLACE_MAX} value={event.place} placeholder={t("The town hall, Mill Road")} onChange={(change) => setEvent({ ...event, place: change.target.value })} />
                    </label>
                    <button type="button" className="button button-small button-quiet mt-3" onClick={() => setEvent(null)}>{t("Take the gathering out")}</button>
                  </fieldset>
                ) : (
                  <button type="button" className="button button-small me-2" onClick={() => setEvent({ startsAt: "", endsAt: "", place: "" })}>{t("Add a gathering")}</button>
                )}

                {poll ? (
                  <fieldset className="rounded-2xl bg-surface p-3" aria-invalid={result.field === "poll" || undefined}>
                    <legend className="label px-1">{t("Poll")}</legend>
                    <div className="space-y-2">
                      {poll.options.map((option, at) => (
                        <div key={at} className="flex gap-2">
                          <input
                            className="field"
                            aria-label={t("Answer {number}", { number: at + 1 })}
                            placeholder={t("Answer {number}", { number: at + 1 })}
                            maxLength={POLL_OPTION_MAX}
                            value={option}
                            onChange={(event) => setPoll({ ...poll, options: poll.options.map((one, index) => (index === at ? event.target.value : one)) })}
                          />
                          {poll.options.length > POLL_OPTIONS_MIN ? (
                            <button type="button" className="button button-small button-quiet shrink-0" aria-label={t("Take out answer {number}", { number: at + 1 })} onClick={() => setPoll({ ...poll, options: poll.options.filter((_, index) => index !== at) })}><CrossMark /></button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {poll.options.length < POLL_OPTIONS_MAX ? <button type="button" className="button button-small" onClick={() => setPoll({ ...poll, options: [...poll.options, ""] })}>{t("Add an answer")}</button> : null}
                      <label className="flex items-center gap-2 text-sm">
                        {t("Open for")}
                        <select className="field w-auto py-1" value={poll.days} onChange={(event) => setPoll({ ...poll, days: Number(event.target.value) as PollDays })}>
                          {POLL_DAYS.map((days) => (
                            <option key={days} value={days}>{t(DAYS_LABEL[days])}</option>
                          ))}
                        </select>
                      </label>
                      <button type="button" className="button button-small button-quiet" onClick={() => setPoll(null)}>{t("Take the poll out")}</button>
                    </div>
                  </fieldset>
                ) : (
                  <button type="button" className="button button-small" onClick={() => setPoll({ options: ["", ""], days: 1 })}>{t("Add a poll")}</button>
                )}

                <div className="rounded-2xl bg-surface p-3">
                  {anonymous && !team ? (
                    <>
                      <p className="font-semibold">{t("Exact position: not shared")}</p>
                      <p className="hint">{t("An anonymous post never shares an exact position: it says only the town or neighbourhood.")}</p>
                    </>
                  ) : (
                    <>
                      <AskingPeeper asks="place" className="mb-2" />
                      <p className="font-semibold">{exact ? t("Exact position: shared for this post") : t("Exact position: not shared")}</p>
                      <p className="hint">{t("By default a post says only the town or neighbourhood. Share an exact position only if it is safe for you to do so.")}</p>
                      <p className="hint">{t("Near a shelter, a clinic or a social facility, or from a spot you post from often, others see it only to about 500 metres.")}</p>
                      {exact ? (
                        <p className="mt-2 text-sm">
                          {exactWords === "" ? t("Finding the street…") : exactWords ? t("Near {place}", { place: exactWords }) : t("Shared: it will be on the map.")}{" "}
                          <button type="button" className="button button-small button-quiet" onClick={() => setExact(null)}>{t("Do not share it")}</button>
                        </p>
                      ) : (
                        <button type="button" className="button button-small mt-2" onClick={askForPosition}>{t("Share my exact position for this post")}</button>
                      )}
                      {exactProblem ? <p role="alert" className="error mt-2">{exactProblem}</p> : null}
                    </>
                  )}
                </div>

                {/* (in one of the communities the writer is in: lib/social/communities.ts) */}
                {teams.length && !isReply ? (
                  <div data-post-as>
                    <label className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{t("Post as")}</span>
                      <select value={team} onChange={(event) => { setTeam(event.target.value); setInCommunity(""); }} className="field w-auto py-1">
                        <option value="">{t("Yourself")}</option>
                        {teams.map((one) => <option key={one.id} value={one.id}>@{one.name}{one.role === "REPORTER" ? t(", for its editors") : ""}</option>)}
                      </select>
                    </label>
                    {forEditors ? <p className="hint mt-1">{t("It goes to the outlet's editors, who decide whether to publish it.")}</p> : null}
                  </div>
                ) : null}

                {communities.length && !team ? (
                  <label className="flex flex-wrap items-center justify-between gap-2" data-post-in>
                    <span className="font-semibold">{t("Post in")}</span>
                    <select value={inCommunity} onChange={(event) => setInCommunity(event.target.value)} className="field w-auto py-1">
                      <option value="">{t("Your profile and feeds only")}</option>
                      {communities.map((one) => <option key={one.id} value={one.id}>{t("{name} too", { name: one.name })}</option>)}
                    </select>
                  </label>
                ) : null}

                {/* (protecting the reporter and their sources: lib/posts/anonymous.ts; their defaults are in Settings, Safety) */}
                <div className="rounded-2xl bg-surface p-3" data-source-protection>
                  {team ? <p className="text-sm">{t("A post for an outlet is in its name, and is never anonymous. To protect yourself or a source, post from your own account.")}</p> : (
                  <label className="flex items-start gap-3">
                    <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} />
                    <span>{t("Post as “Anonymous source”")} <span className="block text-sm text-ink-soft">{t("Your name, picture and profile are not shown with it, nor in what it sends anyone. WePeep's moderators can still see who posted it, and the law can require WePeep to say.")}</span></span>
                  </label>
                  )}
                  {place.trim() ? (
                    <label className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span>{t("Show where it was made")}</span>
                      <select value={placeDelay} onChange={(event) => setPlaceDelay(Number(event.target.value) as PlaceDelay)} className="field w-auto py-1">
                        {PLACE_DELAYS.map((minutes) => <option key={minutes} value={minutes}>{t(PLACE_DELAY_WORDS[minutes])}</option>)}
                      </select>
                    </label>
                  ) : null}
                </div>
              </div>
            </details>
          ) : null}

          {result.error ? <p role="alert" className="error">{result.error}</p> : null}
          <div className="sticky bottom-0 -mx-4 bg-paper px-4 py-2" style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}>
            <button type="button" className="button button-primary w-full sm:w-auto" disabled={!canContinue} onClick={() => setStep("claims")}>
              {t("Next: mark claims")}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-6">
          <div>
            <h2 className="label">{t("Tap each sentence that is a claim of fact")}</h2>
            <p className="hint">{t("A claim is something that could be shown to be true or false. Opinions and questions are not claims: leave them unmarked.")}</p>
            <ul className="mt-3 space-y-2">
              {sentences.map((sentence, index) => {
                const on = sentence.text in marked;
                return (
                  <li key={`${sentence.start}-${index}`}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(sentence.text)}
                      className={`w-full rounded-lg border p-3 text-left font-display text-lg ${on ? "border-brand bg-raised" : "border-rule bg-surface"}`}
                    >
                      <span className="kicker mb-1 block">{on ? t("Claim") : t("Not a claim")}</span>
                      {sentence.text}
                    </button>
                    {on ? (
                      <div className="ml-3 mt-2 border-l-2 border-brand pl-3">
                        {marked[sentence.text].length === 0 ? (
                          <p className="mb-2 text-sm text-ink-soft">{t("No evidence yet: this claim will show as Unsupported until some is attached, by you or by anyone else.")}</p>
                        ) : null}
                        {about && !marked[sentence.text].some((row) => row.url.trim() === about.url) ? (
                          <button
                            type="button"
                            className="button button-small mb-2"
                            onClick={() => setMarked((current) => ({ ...current, [sentence.text]: [...current[sentence.text], newRow({ url: about.url, title: about.title, type: "NEWS_ARTICLE" })] }))}
                          >
                            {t("+ Attach the news story as evidence")}
                          </button>
                        ) : null}
                        <EvidenceRows idPrefix={`claim-${index}`} rows={marked[sentence.text]} onChange={(rows) => setMarked((current) => ({ ...current, [sentence.text]: rows }))} />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>

          {challenge ? (
            <fieldset>
              <legend className="label">{t("Your evidence against the claim you are challenging")}</legend>
              <p className="hint mb-2">{t("A challenge needs at least one piece of counter-evidence.")}</p>
              <EvidenceRows idPrefix="counter" rows={counter} onChange={setCounter} noteLabel={t("What does this piece show? (optional)")} />
            </fieldset>
          ) : null}

          <p className="text-sm" role="status">
            {claimCount === 0 ? t("No claims marked. The post will be published, but it will not be carried into the wide feeds.") : claimCount === 1 ? t("1 claim marked.") : t("{count} claims marked.", { count: claimCount })}
          </p>
          {result.error ? <p role="alert" className="error">{result.error}</p> : null}
          {scheduling !== null ? (
            <label className="block" data-schedule>
              <span className="label">{t("Publish at")}</span>
              <input type="datetime-local" className="field" value={scheduling} onChange={(event) => setScheduling(event.target.value)} aria-invalid={result.field === "publishAt" || undefined} />
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="button" onClick={() => setStep("write")} disabled={publishing}>{t("Back to the text")}</button>
            {scheduling === null ? (
              <>
                {holding !== null ? (
                  <button type="button" className="button button-primary" onClick={() => setHolding(null)} aria-live="polite" data-undo>
                    {t("Undo · sending in {seconds}", { seconds: holding })}
                  </button>
                ) : (
                  <button type="button" className="button button-primary" onClick={publish} disabled={publishing}>
                    {publishing ? t("Publishing…") : isReply ? (replyTo?.thread ? t("Add to thread") : t("Publish reply")) : forEditors ? t("Send to the editors") : t("Publish")}
                  </button>
                )}
                {canSchedule && !team ? <button type="button" className="button" onClick={() => setScheduling(asLocalInput(new Date(Date.now() + 3_600_000).toISOString()))} disabled={publishing}>{t("Schedule")}</button> : null}
              </>
            ) : (
              <>
                <button type="button" className="button button-primary" onClick={schedule} disabled={publishing || !scheduling}>{publishing ? t("Scheduling…") : t("Schedule")}</button>
                <button type="button" className="button button-quiet" onClick={() => setScheduling(null)} disabled={publishing}>{t("Publish now instead")}</button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
