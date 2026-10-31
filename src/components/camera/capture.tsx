"use client";

// The camera: the app's way of reporting. Open it; tap the button for a picture, or hold it to record (letting go
// ends the recording; a finger that slides off the button while holding leaves it recording by itself, until a tap ends
// it: the owner, 14 and 23 October 2026). A clock at the top counts while it records; how long a clip may be (CLIP_MAX_SECONDS) is
// never shown: the recording simply ends there. Say in a line what it shows, and post. The clip is handed to the
// outbox (lib/outbox), which sends it in the background, with a connection or once there is one, while the feed of
// clips is already on the screen.
//
// What is taken is a picture or a video like any other upload: on the server its hidden details (where, when, on what
// device) are removed before it is stored, and faces can be blurred before it is shown (the same steps the editor
// has).
//
// The camera is asked for only in the installed app. The website is for looking around: this screen is not shown
// there, and it must not switch a visitor's camera on behind a page that says "get the app".
//
// Someone not signed in who taps the round button sees the camera all the same; recording, choosing a video and
// writing a report ask them to sign in first, and bring them back here.
//
// The flash (the owner, 14 October 2026: "there should be a option for flash or no flash"), off as the camera opens: the
// camera's own light where it has one and the browser lets a page use it (most back cameras, on Android), on for the
// moment of a picture and all the while it records; for the camera facing the person, which has no light, the screen
// itself lit white for the moment of a picture. Where there is no light to use, there is no flash button.
//
// The timer (the owner, 15 October 2026, from the list of what other apps have: "a self-timer"): off, 3 or 10 seconds.
// With it on, a tap counts down on the screen (felt each second in the hand) and then takes the picture; another tap
// stops the count. A hold still records at once.
//
// A picture or a clip looked over before it is posted can be saved to the phone, or kept as a draft on it (it waits
// under "On this device" until it is opened again: /capture?draft=<id>). A picture can be edited first: words, a
// drawing, a filter (components/media/picture-editor.tsx); the post then says it was edited.
//
// Raw (the owner's spec, 29 October 2026: "a raw mode with no filters, effects, or beauty tools"): what the camera sees
// is what is recorded, and the screen says so. A picture can be edited afterwards, and then always says it was.
// After a recording, "Add a take" records another, to be joined to it into one video when it is posted (the server
// joins them: lib/media/join-takes.ts); the takes together are no longer than a clip may be, and the clock counts on
// from where the takes before stopped. Trimming, words and face blurring are for a single take.
// While it records, small tips, one at a time ("Say where and when you are", "Hold steady for 5 seconds"), each
// dismissed with a tap, or switched off in Settings, Appearance (CAMERA_TIPS_KEY). For when filming is not safe, "Sound
// only" (components/camera/sound-report.tsx).
//
// It opens looking at the person holding it; two taps on the picture (or the button in the corner) turn it round.
// The whole of what the camera sees is on the screen, nothing cut off, so what is seen is what is recorded. Two
// fingers, or the two buttons, zoom: with the camera's own zoom where the phone gives the page one, and otherwise by
// enlarging the picture (lib/media/camera.ts has the numbers).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type PointerEvent, type SyntheticEvent } from "react";

import { FaceBlur } from "@/components/composer/face-blur";
import { uploadFile, type BlurArea } from "@/components/composer/upload";
import { VideoBlur } from "@/components/composer/video-blur";
import { buzz } from "@/components/shell/haptics";
import { PictureEditor, editKinds, renderEdited, untouched, type Edits } from "@/components/media/picture-editor";
import { StoryFace } from "@/components/stories/story-face";
import { TrimmedVideo, VideoTrimmer } from "@/components/media/video-trimmer";
import { VideoWordsEditor } from "@/components/media/video-words";
import { TAKES_MAX, clock as lengthWords, type VideoEdits } from "@/lib/media/video-edits";
import type { VideoWord } from "@/lib/media/video-words";
import { PLACE_DELAYS, PLACE_DELAY_WORDS, type PlaceDelay } from "@/lib/posts/anonymous";
import { toast } from "@/components/shell/toasts";
import { HOLD_MS, PICTURE_ZOOM, cameraAsk, clampZoom, clockOf, isDoubleTap, isTap, middleOf, pinched, slidOff, stepZoom, zoomLabel, zoomRangeOf, type Facing, type Press, type ZoomRange } from "@/lib/media/camera";
import { CLIP_AUDIO_BITS, CLIP_MAX_SECONDS, CLIP_VIDEO_BITS, type ClipAnswer } from "@/lib/clips/rules";
import { POSTABLE_GENRES } from "@/lib/clips/genres";
import { STORY_TEXT_MAX, type DuetOf } from "@/lib/stories/rules";
import { mine, newClientId, type OutboxFile } from "@/lib/outbox/logic";
import { askToKeep, getItem, kickOutbox, putItem } from "@/lib/outbox/store";
import { LIMITS } from "@/lib/posts/input";
import { CAMERA_TIPS_KEY } from "@/lib/site";
import { metresFrom, placePoint, positionAllowed } from "@/components/camera/near";

/** What a phone's recorder can write, best first: MP4 plays everywhere; WebM is what some browsers offer instead. */
const KINDS = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
/** A recording shorter than this is not kept: the picture taken as the button was pressed is kept instead. */
const TOO_SHORT_MS = 1000;
/** With the flash on, how long its light is on before the picture is taken: long enough for the camera to see by it. */
const LIGHT_MS = 400;
/** What can be chosen from the phone instead: a picture or a video. */
const CHOOSABLE = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime";

/** What was taken: a picture or a video. `blurred`: a picture whose faces were blurred here (what is kept is that one). */
/** What was taken. An edited picture: `blob` is the picture made, `base` the picture before the edits (faces blurred, if
 *  they were), `edits` what was done (to edit it again, or to take the edits off). A video: `video`, the part kept and
 *  whether its sound goes (the site makes that copy; the whole recording stays here until then). */
/** `chosenAt`: when the phone says a file chosen from it ("Upload") was made: it may be long before it is posted. */
/** What was taken. `inApp`: recorded with this camera (not chosen from the phone), at `recordedAt` (only just now: a
 *  draft opened again does not say when). */
type Clip = { blob: Blob; url: string; name: string; kind: "IMAGE" | "VIDEO"; blurred?: boolean; base?: Blob; edits?: Edits; video?: VideoEdits; words?: VideoWord[]; chosenAt?: number; inApp?: boolean; recordedAt?: number; seconds?: number };
/** A take recorded before the one being looked over, to be joined to it (`seconds`: how long, as the camera timed it). */
type Take = { blob: Blob; name: string; seconds: number; recordedAt?: number };
/** How long after recording something the phone is still taken to be where it was recorded, to say how near the place. */
const STILL_THERE_MS = 30 * 60_000;

/** A moment as a date-and-time field shows it (the phone's own time zone). */
function asLocalField(at: number): string {
  const date = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}
/** The timer's settings, in seconds (0: off). */
const TIMERS = [0, 3, 10] as const;
/** The tips while recording, one at a time, a new one every TIP_MS. */
export const RECORDING_TIPS = ["Say where and when you are.", "Hold steady for 5 seconds.", "Show something that places it: a street sign, a landmark.", "Film wide first, then closer.", "Keep bystanders' faces out of it where you can."] as const;
const TIP_MS = 6000;
/** (the camera's zoom and light are not yet in TypeScript's description of a camera) */
type CameraAsk = MediaTrackConstraints & { advanced: (MediaTrackConstraintSet & { zoom?: number; torch?: boolean })[] };
type Point = { x: number; y: number };

/** How far apart two fingers are. */
function apartOf(fingers: Map<number, Point>): number {
  const [one, other] = [...fingers.values()];
  return one && other ? Math.hypot(one.x - other.x, one.y - other.y) : 0;
}

/**
 * For a camera that cannot zoom by itself: the middle of its picture, enlarged as it is on the screen, drawn again
 * and again onto a canvas of the picture's own size, with the camera's own sound. What is recorded is what was seen.
 */
function enlargedBy(times: number, camera: MediaStream, picture: HTMLVideoElement): { stream: MediaStream; end: () => void } | null {
  const canvas = document.createElement("canvas");
  canvas.width = picture.videoWidth;
  canvas.height = picture.videoHeight;
  const pen = canvas.getContext("2d");
  if (!pen || !canvas.width || !canvas.height || typeof canvas.captureStream !== "function") return null;
  let frame = 0;
  const draw = () => {
    const from = middleOf(picture.videoWidth, picture.videoHeight, times);
    if (from.width && from.height) {
      // (a phone turned on its side while recording changes the picture's shape: it is fitted in, not stretched)
      const fit = Math.min(canvas.width / from.width, canvas.height / from.height);
      const [width, height] = [from.width * fit, from.height * fit];
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(picture, from.x, from.y, from.width, from.height, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    }
    frame = requestAnimationFrame(draw);
  };
  draw();
  const made = canvas.captureStream(30);
  camera.getAudioTracks().forEach((track) => made.addTrack(track));
  return {
    stream: made,
    end: () => {
      cancelAnimationFrame(frame);
      made.getVideoTracks().forEach((track) => track.stop());
    },
  };
}

/**
 * What the camera shows at this moment, at the camera's own size: the middle of it when its picture is enlarged on the
 * screen (`times`), as it would be recorded. The camera facing the person is kept the right way round, as its videos are.
 */
function frameOf(picture: HTMLVideoElement, times: number): HTMLCanvasElement | null {
  const from = middleOf(picture.videoWidth, picture.videoHeight, times);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(from.width);
  canvas.height = Math.round(from.height);
  const pen = canvas.getContext("2d");
  if (!pen || !canvas.width || !canvas.height) return null;
  pen.drawImage(picture, from.x, from.y, from.width, from.height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** How long a video file is, in seconds, as the device reads it; null when it cannot say. */
function lengthOf(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.muted = true;
    const done = (seconds: number | null) => {
      probe.removeAttribute("src");
      resolve(seconds);
    };
    probe.onloadedmetadata = () => done(Number.isFinite(probe.duration) ? probe.duration : null);
    probe.onerror = () => done(null);
    probe.src = url;
  });
}

/** Where someone not signed in goes to sign in, and comes back to the camera from. */
const SIGN_IN = "/signin?callbackUrl=%2Fcapture";

/**
 * `answering`: the post this clip is made to answer (/capture?answer=<post>), which it quotes. `story`: what is taken
 * is added to the person's story instead of posted (/capture?story=1, from the Inbox; lib/stories/index.ts). `duet`: the
 * story it answers side by side (/capture?duet=<story>): that one plays beside the camera, from its start each time a
 * recording begins, and what is taken is a story of the person's own that plays beside it.
 */
export function Capture({ viewerId, homePlace, places, answering = null, story = false, duet = null, safety = { anonymous: false, placeDelay: 0 } }: { viewerId: string | null; homePlace: string | null; places: string[]; answering?: ClipAnswer | null; story?: boolean; duet?: DuetOf | null; safety?: { anonymous: boolean; placeDelay: PlaceDelay } }) {
  const router = useRouter();
  /** The story a duet answers, playing beside the camera. */
  const original = useRef<HTMLVideoElement>(null);
  const toStory = story || duet !== null;
  const preview = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const pieces = useRef<Blob[]>([]);
  /**
   * The press of the button: which finger (or key), where it went down, the picture taken at that moment (kept if
   * it was a tap, or if what it recorded was too short), whether it has started a recording, and the wait that
   * turns it from a tap into a hold.
   */
  const press = useRef({ id: null as number | string | null, x: 0, y: 0, shot: null as HTMLCanvasElement | null, began: false, wait: null as ReturnType<typeof setTimeout> | null });
  /** A recording going on by itself, after the finger moved off (the same as `locked`, for the moment between drawings). */
  const lockedNow = useRef(false);
  /**
   * The finger (or key) that went down on the button to end a recording. It ends as it is lifted, not as it goes down:
   * the clip to look over takes the camera's place at once, and the tap's click, which comes as the finger is lifted,
   * would land on what is there then (Retake, Draft, Post) instead of on the button.
   */
  const ending = useRef<number | string | null>(null);
  /** A picture just taken, on its way to being looked over: the button waits until it is (one tap, one picture). */
  const keeping = useRef(false);
  /** Whether the camera's own light is on, and the zoom it is at (both are asked of the camera together). */
  const torchOn = useRef(false);
  const zoomNow = useRef({ zoom: 1, native: false });
  const picker = useRef<HTMLInputElement>(null);
  /** The fingers on the picture: where each is, the pinch two of them are making, and the tap one may be making. */
  const fingers = useRef({ at: new Map<number, Point>(), pinch: null as { apart: number; zoom: number } | null, alone: false, down: { at: 0, x: 0, y: 0 } as Press, tapped: null as Press | null });
  /** The zoom the camera is to be set to next, while it is still being set to the one before. */
  const wanted = useRef<number | null>(null);
  const setting = useRef(false);
  /** Ends the enlarged picture a recording is being made from (see enlargedBy). */
  const enlarged = useRef<(() => void) | null>(null);
  /** How many times the camera has been asked for again after being taken away (see the camera's effect). */
  const takenAway = useRef(0);

  const [facing, setFacing] = useState<Facing>("user");
  const [range, setRange] = useState<ZoomRange>(PICTURE_ZOOM);
  const [zoom, setZoom] = useState(1);
  const [shape, setShape] = useState({ width: 9, height: 16 });
  const [again, setAgain] = useState(0);   // (goes up to ask for the camera once more)
  const [camera, setCamera] = useState<"starting" | "ready" | "refused" | "none">("starting");
  const [recording, setRecording] = useState(false);
  const [locked, setLocked] = useState(false);
  const [seconds, setSeconds] = useState(0);
  /** Each picture taken (`count` goes up): the screen flashes white if the flash lit it, and blinks dark if not. */
  const [shutter, setShutter] = useState({ count: 0, lit: false });
  /** The flash as the person chose it; whether the camera has a light of its own; and the screen lit white, as the
   *  light of the camera facing the person, for the moment of a picture. */
  const [flash, setFlash] = useState(false);
  const [torchable, setTorchable] = useState(false);
  const [screenLight, setScreenLight] = useState(false);
  const [clip, setClip] = useState<Clip | null>(null);
  const [caption, setCaption] = useState("");
  /** What it shows, for people who cannot see it (the owner's spec: "Alt text for photos"). */
  const [altText, setAltText] = useState("");
  const [answer, setAnswer] = useState<ClipAnswer | null>(answering);
  /** What it is about (lib/clips/genres.ts): the feed of the clips it goes in. None: For you only. */
  const [genre, setGenre] = useState<string | null>(null);
  const [place, setPlace] = useState(homePlace ?? "");
  const [blurring, setBlurring] = useState(false);
  const [areas, setAreas] = useState<BlurArea[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [trimming, setTrimming] = useState(false);
  /** Putting words on the video: captions and labels (components/media/video-words.tsx). */
  const [wording, setWording] = useState(false);
  /** A story for close friends alone (lib/social/close-friends.ts). */
  const [forCloseFriends, setForCloseFriends] = useState(false);
  /** The takes before this one, joined to it when it is posted, and how long they are together. */
  const [takes, setTakes] = useState<Take[]>([]);
  const takenSeconds = takes.reduce((sum, take) => sum + take.seconds, 0);
  /** It shows injury, violence or death: covered until each person chooses to see it. */
  const [sensitive, setSensitive] = useState(false);
  /** Made or changed with AI (lib/posts/credibility.ts): the clip says so. */
  const [aiMade, setAiMade] = useState(false);
  /** As "Anonymous source", and how long before its place is shown: the reporter's defaults at first (lib/posts/anonymous.ts). */
  const [anonymous, setAnonymous] = useState(safety.anonymous);
  const [placeDelay, setPlaceDelay] = useState<PlaceDelay>(safety.placeDelay);
  /** Whether the post may say how near the place it was recorded ("On scene"), the phone working it out
   *  (components/camera/near.ts): on at first when the phone already lets the site know where it is. */
  const [sayNear, setSayNear] = useState(false);
  useEffect(() => {
    void positionAllowed().then((allowed) => allowed && setSayNear(true));
  }, []);
  /** When what was chosen from the phone happened (a date-and-time field's value): said on the clip. Empty: not said. */
  const [happened, setHappened] = useState("");
  /** The draft on this phone this clip was opened from: posting it, or keeping it again, replaces it. */
  const [draftId, setDraftId] = useState<string | null>(null);
  /** Whether a draft asked for (/capture?draft=) has been looked for: until then the camera is not switched on. */
  const [draftLooked, setDraftLooked] = useState(() => typeof window === "undefined" || !new URLSearchParams(window.location.search).has("draft"));
  const [timer, setTimer] = useState<(typeof TIMERS)[number]>(0);
  /** The seconds left before the timer's picture, while it counts. */
  const [counting, setCounting] = useState<number | null>(null);
  /** The tips while recording: whether they are shown (switched off on this phone, or dismissed), and which. */
  const [tips, setTips] = useState(true);
  const [tip, setTip] = useState(0);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the choice is kept on this phone: read once after mounting
      if (localStorage.getItem(CAMERA_TIPS_KEY) === "off") setTips(false);
    } catch {
      /* not kept */
    }
  }, []);
  useEffect(() => {
    if (!recording || !tips) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- each recording starts from the first tip
    setTip(0);
    const next = setInterval(() => setTip((at) => (at + 1) % RECORDING_TIPS.length), TIP_MS);
    return () => clearInterval(next);
  }, [recording, tips]);
  const countdown = useRef<ReturnType<typeof setInterval> | null>(null);

  // A clip kept as a draft on this phone, opened again (/capture?draft=<id>): looked over, as it was left. (Before the
  // camera's own effect, so that the camera is let go of at once when there is a draft to show.)
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("draft");
    if (!id) return;
    let live = true;
    getItem(id)
      .then((item) => {
        const file = item?.files[0];
        if (!live || !item || !file || item.kind !== "draft" || !item.draft?.clip || !mine(item, viewerId)) return;
        const kind = file.blob.type.startsWith("image/") ? "IMAGE" : "VIDEO";
        const layers = file.editLayers as Edits | undefined;
        setDraftId(item.id);
        setCaption(item.draft.body);
        setPlace(item.draft.place);
        setAnswer(item.draft.answering ?? null);
        setGenre(item.draft.genre ?? null);
        setAreas(file.blurAreas?.length ? file.blurAreas : null);
        if (kind === "VIDEO" && file.takes?.length) {
          const all = [file.blob, ...file.takes];
          const seconds = (at: number) => file.takeSeconds?.[at] ?? 0;
          setTakes(all.slice(0, -1).map((blob, at) => ({ blob, name: at ? `take-${at + 1}` : file.name, seconds: seconds(at) })));
          const last = all[all.length - 1];
          return setClip({ blob: last, url: URL.createObjectURL(last), name: `take-${all.length}`, kind, inApp: true, seconds: seconds(all.length - 1) });
        }
        setClip({ blob: file.blob, url: URL.createObjectURL(file.blob), name: file.name, kind, blurred: file.blurred, base: layers ? file.editBase : undefined, edits: layers, video: kind === "VIDEO" ? file.videoEdits : undefined, words: kind === "VIDEO" ? file.words : undefined, inApp: file.capture?.inApp });
      })
      .catch(() => undefined)
      .finally(() => live && setDraftLooked(true));
    return () => {
      live = false;
    };
  }, [viewerId]);

  // The camera is on while this screen is the camera (not while a clip is being looked over), and off when it is left.
  useEffect(() => {
    if (clip || !draftLooked) return;
    if (document.documentElement.dataset.app !== "1") return;   // (never on the website: see the top of this file)
    let live = true;
    let mine: MediaStream | null = null;
    const asking: ReturnType<typeof setTimeout>[] = [];
    // The camera is asked for once at a time, each request after the one before has been let go of (cameraTurn, at
    // the foot of this file). Two requests at once, as happens when a screen is opened, closed and opened again in
    // the same moment, can leave the one that is kept with sound and no picture.
    const opened = cameraTurn.then(async () => {
      if (!live) return;   // (closed again before its turn came: the camera is never switched on)
      const devices = navigator.mediaDevices;
      if (!devices?.getUserMedia) return setCamera("none");
      try {
        const found = await devices.getUserMedia(cameraAsk(facing));
        if (!live) return found.getTracks().forEach((track) => track.stop());
        mine = found;
        stream.current = found;
        if (preview.current) {
          preview.current.srcObject = found;
          void preview.current.play().catch(() => undefined);
        }
        // Each camera starts as it is, at "1×", zoomed by enlarging its picture, until it says it has a zoom of its
        // own. A phone may not say so until the picture is coming, so it is asked again over the first few seconds.
        setRange(PICTURE_ZOOM);
        setZoom(1);
        setTorchable(false);
        torchOn.current = false;
        setCamera("ready");
        const track = found.getVideoTracks()[0];
        // A phone can take the camera away while this screen is open (another app wants it, or the phone lets go of
        // it): the picture then stops for good. A recording being made is ended there, with what it has. Otherwise
        // the camera is asked for again, a few times at most, so that one that keeps going away is not asked for ever.
        track?.addEventListener("ended", () => {
          if (!live) return;
          if (recorder.current?.state === "recording") return recorder.current.stop();
          takenAway.current += 1;
          if (takenAway.current > 3) return setCamera("none");
          setCamera("starting");
          setAgain((count) => count + 1);
        });
        let known = false;
        const learn = () => {
          if (!live || !track) return;
          // (a light of its own, which the flash can use: said, like the zoom, once the picture is coming)
          if ((track.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setTorchable(true);
          if (known || recorder.current?.state === "recording") return;
          const own = zoomRangeOf(track.getCapabilities?.(), (track.getSettings() as { zoom?: number }).zoom);
          if (!own) return;
          known = true;
          setRange(own);
          setZoom(own.unit);
        };
        learn();
        for (const after of [400, 1200, 3000]) asking.push(setTimeout(learn, after));
      } catch (error) {
        if (live) setCamera(error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError") ? "refused" : "none");
      }
    });
    cameraTurn = opened.catch(() => undefined);
    return () => {
      live = false;
      asking.forEach(clearTimeout);
      wanted.current = null;
      mine?.getTracks().forEach((track) => track.stop());   // (at once: the camera's light goes out as the screen does)
      if (stream.current === mine) stream.current = null;
    };
  }, [facing, clip, again, draftLooked]);

  // The camera's own zoom is set one change at a time, each time to the latest wish (a pinch makes many in a second).
  const setCameraZoom = useCallback((to: number) => {
    wanted.current = to;
    if (setting.current) return;
    setting.current = true;
    void (async () => {
      for (let next = wanted.current; next !== null; next = wanted.current) {
        wanted.current = null;
        const track = stream.current?.getVideoTracks()[0];
        if (!track) break;
        try {
          // (with the light, if it is on: a camera is asked for everything at once)
          const ask: CameraAsk = { advanced: [{ zoom: next, ...(torchOn.current ? { torch: true } : {}) }] };
          await track.applyConstraints(ask);
        } catch {
          // The camera would not do it after all: from here on its picture is enlarged instead.
          if (stream.current?.getVideoTracks()[0] === track && track.readyState === "live") {
            wanted.current = null;
            setRange(PICTURE_ZOOM);
            setZoom(1);
          }
        }
      }
      setting.current = false;
    })();
  }, []);

  useEffect(() => {
    zoomNow.current = { zoom, native: range.native };
  }, [zoom, range]);

  /** Turns the camera's own light on or off (with its zoom as it is: a camera is asked for everything at once). */
  const light = useCallback(async (on: boolean) => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || torchOn.current === on) return;
    torchOn.current = on;
    try {
      const { zoom: at, native } = zoomNow.current;
      const ask: CameraAsk = { advanced: [{ torch: on, ...(native ? { zoom: at } : {}) }] };
      await track.applyConstraints(ask);
    } catch {
      torchOn.current = false;   // (it would not light after all)
    }
  }, []);

  const stop = useCallback(() => {
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
  }, []);

  /** Keeps a picture taken from the camera, to look over (the screen flashes white if the flash lit it, and blinks if not). */
  const keep = useCallback((shot: HTMLCanvasElement | null, lit = false) => {
    if (keeping.current) return;
    if (!shot) return setProblem("No picture could be taken just now. Try again.");
    keeping.current = true;
    buzz("tap");
    setShutter((now) => ({ count: now.count + 1, lit }));
    shot.toBlob((blob) => {
      if (!blob) {
        keeping.current = false;
        return setProblem("No picture could be taken just now. Try again.");
      }
      setProblem(null);
      // (shown once the flash has been seen)
      setTimeout(() => {
        keeping.current = false;
        setClip({ blob, url: URL.createObjectURL(blob), name: "picture.jpg", kind: "IMAGE", inApp: true, recordedAt: Date.now() });
      }, 180);
    }, "image/jpeg", 0.92);
  }, []);

  const start = useCallback(() => {
    if (!stream.current || recorder.current?.state === "recording") return;
    const kind = KINDS.find((candidate) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(candidate));
    if (!kind) return setProblem("This device cannot record video here. Choose a video you have already taken instead.");
    setProblem(null);
    pieces.current = [];
    // A camera with a zoom of its own is recorded as it is. One without has had its picture enlarged on the screen:
    // the same enlarged picture is what is recorded, and it stays as it is until the recording ends.
    const large = !range.native && zoom > 1 && preview.current ? enlargedBy(zoom, stream.current, preview.current) : null;
    if (!range.native && zoom > 1 && !large) setZoom(1);   // (it cannot be done here: shown as it will be recorded)
    enlarged.current = large?.end ?? null;
    const made = new MediaRecorder(large?.stream ?? stream.current, { mimeType: kind, videoBitsPerSecond: CLIP_VIDEO_BITS, audioBitsPerSecond: CLIP_AUDIO_BITS });
    made.ondataavailable = (event) => {
      if (event.data.size) pieces.current.push(event.data);
    };
    const began = performance.now();
    made.onstop = () => {
      enlarged.current?.();
      enlarged.current = null;
      buzz("tap");
      setRecording(false);
      setLocked(false);
      lockedNow.current = false;
      const type = kind.split(";")[0];
      const blob = new Blob(pieces.current, { type });
      pieces.current = [];
      // (a hold let go of at once is not a clip: under a second there is nothing to see, and the file may not even be
      // whole. A picture is what the person meant: the one taken as the button went down, or, with the light on, one
      // taken now, by its light.)
      if (blob.size === 0 || performance.now() - began < TOO_SHORT_MS) {
        const lit = torchOn.current;
        const shot = lit && preview.current ? frameOf(preview.current, range.native ? 1 : zoom) : press.current.shot;
        void light(false);
        return keep(shot, lit);
      }
      void light(false);
      setClip({ blob, url: URL.createObjectURL(blob), name: `clip.${type === "video/mp4" ? "mp4" : "webm"}`, kind: "VIDEO", inApp: true, recordedAt: Date.now(), seconds: (performance.now() - began) / 1000 });
    };
    recorder.current = made;
    // (with the flash on, the camera that looks away records by its own light, from the start to the end)
    if (flash && facing === "environment" && torchable) void light(true);
    made.start(1000);
    buzz("firm");
    setSeconds(0);
    setRecording(true);
  }, [range, zoom, keep, light, flash, facing, torchable]);

  // The button. Down: the picture of that moment is taken (cheap, and kept only if wanted), and a short wait begins.
  // Up before the wait is over: a tap, and the picture is kept. The wait over with the finger still down: a hold, and
  // it records until the finger is lifted. A finger that slides off the button while down (or a key held down) leaves
  // the recording going by itself, until the next tap. A tap while recording ends it, as it is lifted (`ending`).
  function pressDown(id: number | string, x: number, y: number) {
    if (recording) {
      ending.current = id;
      return;
    }
    if (countdown.current) return stopCountdown();   // (a tap while the timer counts: no picture)
    if (keeping.current) return;
    const now = press.current;
    if (now.wait) clearTimeout(now.wait);
    const shot = preview.current ? frameOf(preview.current, range.native ? 1 : zoom) : null;
    press.current = { id, x, y, shot, began: false, wait: null };
    press.current.wait = setTimeout(() => {
      const still = press.current;
      if (still.id !== id || still.began) return;
      still.wait = null;
      still.began = true;
      if (typeof id === "string") lock();   // (a key held down: recording goes on after it is let go)
      start();
    }, HOLD_MS);
  }
  function lock() {
    if (!lockedNow.current) buzz("tap");
    lockedNow.current = true;
    setLocked(true);
  }
  function pressMove(id: number, x: number, y: number, button?: DOMRect) {
    const now = press.current;
    const middle = button ? { x: button.left + button.width / 2, y: button.top + button.height / 2, radius: button.width / 2 } : undefined;
    if (now.id !== id || lockedNow.current || !slidOff(now, { x, y }, middle)) return;
    if (!now.began) {
      if (now.wait) clearTimeout(now.wait);
      now.wait = null;
      now.began = true;
      start();
    }
    lock();
  }
  function pressUp(id: number | string, cancelled = false) {
    if (ending.current === id) {
      ending.current = null;
      return stop();
    }
    const now = press.current;
    if (now.id !== id) return;
    now.id = null;
    if (now.wait) clearTimeout(now.wait);
    now.wait = null;
    if (!now.began) {
      if (!cancelled) {
        if (timer) startCountdown();   // a tap with the timer on: the picture once it has counted down
        else void snap(now.shot);   // a tap: the picture
      }
      return;
    }
    if (!lockedNow.current) stop();   // a hold: letting go ends it
  }
  /**
   * A tap's picture: the one of the moment the button went down; with the flash on, one taken a moment later, by its
   * light (the camera's own, or the screen lit white for the camera facing the person).
   */
  async function snap(shot: HTMLCanvasElement | null) {
    const byScreen = flash && facing === "user";
    const byTorch = flash && facing === "environment" && torchable;
    if (!byScreen && !byTorch) return keep(shot);
    if (keeping.current) return;
    keeping.current = true;   // (the button waits while the light is on)
    if (byScreen) setScreenLight(true);
    else await light(true);
    await new Promise((done) => setTimeout(done, LIGHT_MS));
    const lit = preview.current ? frameOf(preview.current, range.native ? 1 : zoom) : null;
    if (byScreen) setScreenLight(false);
    else void light(false);
    keeping.current = false;
    keep(lit ?? shot, true);
  }
  /** The timer's count: a number on the screen each second, felt in the hand, then the picture of that moment. */
  function startCountdown() {
    let left: number = timer;
    setCounting(left);
    buzz("tap");
    countdown.current = setInterval(() => {
      left -= 1;
      if (left > 0) {
        setCounting(left);
        buzz("tap");
        return;
      }
      stopCountdown();
      void snap(preview.current ? frameOf(preview.current, range.native ? 1 : zoom) : null);
    }, 1000);
  }
  function stopCountdown() {
    if (countdown.current) clearInterval(countdown.current);
    countdown.current = null;
    setCounting(null);
  }

  function toggleFlash() {
    const next = !flash;
    setFlash(next);
    // (while the camera that looks away is recording, its light follows at once)
    if (recording && facing === "environment" && torchable) void light(next);
  }

  // while recording: the clock (on from the takes before, if any), and the end of the longest clip there may be
  useEffect(() => {
    if (!recording) return;
    const began = performance.now();
    const clock = setInterval(() => {
      const passed = takenSeconds + (performance.now() - began) / 1000;
      setSeconds(Math.min(passed, CLIP_MAX_SECONDS));
      if (passed >= CLIP_MAX_SECONDS) stop();
    }, 100);
    return () => clearInterval(clock);
  }, [recording, stop, takenSeconds]);

  // (leaving the screen while recording throws the recording away, and lets go of the clip's memory)
  useEffect(() => () => {
    if (countdown.current) clearInterval(countdown.current);
    if (press.current.wait) clearTimeout(press.current.wait);
    if (recorder.current && recorder.current.state !== "inactive") {
      recorder.current.onstop = null;
      recorder.current.stop();
    }
    enlarged.current?.();
  }, []);
  useEffect(() => {
    const url = clip?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [clip]);

  async function choose(file: File) {
    setProblem(null);
    const url = URL.createObjectURL(file);
    // (when it was made, as the phone says: the time it happened is asked, starting from that)
    if (file.type.startsWith("image/")) {
      setHappened(file.lastModified ? asLocalField(file.lastModified) : "");
      return setClip({ blob: file, url, name: file.name || "picture.jpg", kind: "IMAGE", chosenAt: file.lastModified || undefined });
    }
    const length = await lengthOf(url);
    if (length !== null && length > CLIP_MAX_SECONDS + 1) {
      URL.revokeObjectURL(url);
      return setProblem(toStory ? "That video is too long for a story." : "That video is too long for a clip. Post it as a report instead.");
    }
    setHappened(file.lastModified ? asLocalField(file.lastModified) : "");
    setClip({ blob: file, url, name: file.name || "clip.mp4", kind: "VIDEO", chosenAt: file.lastModified || undefined });
  }

  function retake() {
    setDraftId(null);
    setClip(null);
    setShutter({ count: 0, lit: false });   // (or the last picture's flash would play again as the camera comes back)
    setAreas(null);
    setBlurring(false);
    setProblem(null);
    setCamera("starting");
  }

  /** The edits made: the picture made from them in the picture's place (the editor closes once it is); with none left,
   *  the picture as it was. */
  async function edited(edits: Edits) {
    if (!clip) return setEditing(false);
    const base = clip.base ?? clip.blob;
    if (untouched(edits)) {
      if (clip.base) setClip({ ...clip, blob: base, url: URL.createObjectURL(base), base: undefined, edits: undefined });
      return setEditing(false);
    }
    try {
      const made = await renderEdited(base, edits);
      setClip({ ...clip, blob: made, url: URL.createObjectURL(made), name: "picture.jpg", base, edits });
    } catch {
      setProblem("The edited picture could not be made on this phone. It is as it was.");
    }
    setEditing(false);
  }

  /** Saves what was taken to the phone: an iPhone's share sheet (where "Save Image" is), elsewhere a download. */
  async function saveToPhone() {
    if (!clip) return;
    const type = clip.blob.type || (clip.kind === "IMAGE" ? "image/jpeg" : "video/mp4");
    const extension = clip.kind === "IMAGE" ? "jpg" : type.includes("webm") ? "webm" : "mp4";
    const name = `prosophic-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "")}.${extension}`;
    const file = new File([clip.blob], name, { type });
    const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (iPhone && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch {
        /* the sheet was closed: nothing saved, nothing to say */
      }
      return;
    }
    const link = document.createElement("a");
    link.href = clip.url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast({ text: "Saved to this phone's downloads" });
  }

  /** What is taken, as the outbox keeps it (`withEdits`: for a draft, what is needed to edit it again). `distance`: how
   *  far from the post's place it was recorded, as the phone worked it out. */
  function fileOf(taken: Clip, withEdits: boolean, distance: number | null = null): OutboxFile {
    if (takes.length && taken.kind === "VIDEO") {
      // (the first take, with the others after it: joined into one video on the server)
      const [first, ...rest] = takes;
      const at = first.recordedAt ? { at: new Date(first.recordedAt).toISOString() } : {};
      return { key: newClientId(), blob: first.blob, name: first.name, blurred: false, takes: [...rest.map((take) => take.blob), taken.blob], takeSeconds: [...takes.map((take) => take.seconds), taken.seconds ?? 0], capture: { inApp: true, distance, ...at }, ...(altText.trim() ? { altText: altText.trim() } : {}) };
    }
    const kinds = taken.edits ? editKinds(taken.edits) : [];
    // (and when it was recorded, by this phone's clock: the angles of an event are put on one clock by it)
    const capture = taken.inApp ? { capture: { inApp: true, distance, ...(taken.recordedAt ? { at: new Date(taken.recordedAt).toISOString() } : {}) } } : {};
    const described = altText.trim() ? { altText: altText.trim() } : {};
    return taken.kind === "IMAGE"
      ? { key: newClientId(), blob: taken.blob, name: taken.name, blurred: Boolean(taken.blurred), edits: kinds.length ? kinds : undefined, ...(withEdits && taken.edits ? { editBase: taken.base, editLayers: taken.edits } : {}), ...capture, ...described }
      : { key: newClientId(), blob: taken.blob, name: taken.name, blurred: Boolean(areas?.length), blurAreas: areas?.length ? areas : undefined, ...(taken.video ? { videoEdits: taken.video } : {}), ...(taken.words?.length ? { words: taken.words } : {}), ...capture, ...described };
  }

  /** How far from the place it was recorded, when the post may say so: only just recorded here, with a place given. */
  async function distanceOf(taken: Clip): Promise<number | null> {
    if (!sayNear || !taken.inApp || !taken.recordedAt || Date.now() - taken.recordedAt > STILL_THERE_MS || !place.trim()) return null;
    return metresFrom(await placePoint(place));
  }

  /** Keeps it on this phone as a draft, to finish later (under "On this device"), and opens the camera again. */
  async function keepDraft() {
    if (!clip || posting) return;
    try {
      askToKeep();
      await putItem({
        id: draftId ?? newClientId(),
        owner: viewerId,
        kind: "draft",
        createdAt: Date.now(),
        post: null,
        draft: { headline: "", body: caption, place: place.trim(), clip: true, ...(answer ? { answering: answer } : {}), ...(genre ? { genre } : {}) },
        files: [fileOf(clip, true)],
        state: "waiting",
        problem: null,
        attempts: 0,
        nextTryAt: 0,
        postUrl: null,
        title: null,
        sentAt: null,
      });
      toast({ text: "Kept as a draft on this phone, under On this device" });
      setCaption("");
      setTakes([]);
      retake();
    } catch {
      setProblem("The draft could not be kept on this phone (it may have no room left).");
    }
  }

  async function post() {
    if (!clip || posting) return;
    if (!viewerId) return router.push(SIGN_IN);
    const words = caption.trim();
    if (!words) return setProblem("Say in a line what this shows.");
    setPosting(true);
    setProblem(null);
    try {
      askToKeep();
      // Handed to the outbox: it is sent in the background, now or when there is a connection, and published once.
      // (Opened from a draft, it takes the draft's place.)
      await putItem({
        id: draftId ?? newClientId(),
        owner: viewerId,
        kind: "post",
        createdAt: Date.now(),
        post: { type: "FOOTAGE", body: words, place: place.trim() || undefined, clip: true, mediaIds: [], links: [], claims: [], ...(sensitive ? { sensitive: true } : {}), ...(aiMade ? { aiMade: true } : {}), anonymous, ...(place.trim() ? { placeDelay } : {}), ...(answer ? { quoteOfId: answer.id } : {}), ...(genre ? { genre } : {}), ...(clip.chosenAt && happened && !Number.isNaN(new Date(happened).getTime()) ? { eventAt: new Date(happened).toISOString() } : {}) },
        draft: null,
        files: [fileOf(clip, false, await distanceOf(clip))],
        state: "waiting",
        problem: null,
        attempts: 0,
        nextTryAt: 0,
        postUrl: null,
        title: null,
        sentAt: null,
      });
      kickOutbox();
      router.push("/clips");
    } catch {
      setPosting(false);
      setProblem("The clip could not be kept on this device to send (it may have no room left). Free some space and try again.");
    }
  }

  useEffect(() => {
    const player = original.current;
    if (!player) return;
    if (recording) {
      player.currentTime = 0;
      void player.play().catch(() => undefined);
    } else player.pause();
  }, [recording]);

  /** Adds what was taken to the person's story (a duet: answering one), and goes to the Inbox, where the stories are. */
  async function shareStory() {
    if (!clip || posting) return;
    if (!viewerId) return router.push(SIGN_IN);
    setPosting(true);
    setProblem(null);
    try {
      const file = fileOf(clip, false);
      const saved = await uploadFile(file.blob, { name: file.name, faceBlurApplied: file.blurred && !file.blurAreas?.length, blurAreas: file.blurAreas, edits: file.edits, videoEdits: file.videoEdits });
      const answer = await fetch("/api/stories", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mediaId: saved.id, text: caption.trim() || undefined, duetOfId: duet?.id, closeFriends: forCloseFriends || undefined }) });
      if (!answer.ok) throw new Error(((await answer.json().catch(() => null)) as { error?: string } | null)?.error ?? "That story could not be added. Please try again.");
      toast({ text: clip.kind === "VIDEO" ? "Added to your story: it is up as soon as the video is ready" : "Added to your story" });
      router.push("/inbox");
    } catch (error) {
      setPosting(false);
      setProblem(error instanceof Error ? error.message : "That story could not be added. Please try again.");
    }
  }

  function turnRound() {
    if (recording || camera !== "ready") return;
    setCamera("starting");
    setFacing((now) => (now === "user" ? "environment" : "user"));
  }

  /** (an enlarged picture is recorded as it was when the recording began: lib/media/camera.ts, and `start` above) */
  const zoomHeld = recording && !range.native;
  function zoomTo(to: number) {
    if (camera !== "ready" || zoomHeld) return;
    const next = clampZoom(to, range);
    if (next === zoom) return;
    setZoom(next);
    if (range.native) setCameraZoom(next);
  }

  // Fingers on the picture. Two of them moving apart or together zoom; one, tapping twice, turns the camera round.
  function fingerDown(event: PointerEvent<HTMLDivElement>) {
    const now = fingers.current;
    now.at.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (now.at.size === 1) {
      now.alone = true;
      now.down = { at: event.timeStamp, x: event.clientX, y: event.clientY };
      return;
    }
    now.alone = false;   // (a second finger: this is not a tap, whatever else it is)
    now.tapped = null;
    now.pinch = now.at.size === 2 ? { apart: apartOf(now.at), zoom } : null;
  }
  function fingerMove(event: PointerEvent<HTMLDivElement>) {
    const now = fingers.current;
    if (!now.at.has(event.pointerId)) return;
    now.at.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (now.pinch && now.at.size === 2) zoomTo(pinched(now.pinch.zoom, now.pinch.apart, apartOf(now.at), range));
  }
  function fingerUp(event: PointerEvent<HTMLDivElement>) {
    const now = fingers.current;
    if (!now.at.delete(event.pointerId)) return;
    now.pinch = null;
    if (now.at.size > 0 || !now.alone) return;
    const up: Press = { at: event.timeStamp, x: event.clientX, y: event.clientY };
    if (event.type !== "pointerup" || !isTap(now.down, up)) {
      now.tapped = null;
    } else if (now.tapped && isDoubleTap(now.tapped, up)) {
      now.tapped = null;
      turnRound();
    } else {
      now.tapped = up;
    }
  }

  function sized(event: SyntheticEvent<HTMLVideoElement>) {
    const { videoWidth, videoHeight } = event.currentTarget;
    if (videoWidth && videoHeight) setShape({ width: videoWidth, height: videoHeight });
  }

  const round = "flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur";

  // ---------------------------------------------------------------- looking a clip over, before it is posted
  if (clip) {
    return (
      <div className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-paper" data-capture="review">
        <div className="relative shrink-0 bg-black">
          {clip.kind === "IMAGE" ? (
            // eslint-disable-next-line @next/next/no-img-element -- a picture just taken, still on this device
            <img src={clip.url} alt="Your picture" className="mx-auto max-h-[52dvh] w-full object-contain" />
          ) : (
            <TrimmedVideo url={clip.url} edits={clip.video} className="mx-auto max-h-[52dvh] w-full object-contain" label="Your clip" />
          )}
          {/* (over the picture's top corner: edit a picture, and save either to the phone) */}
          <div className="absolute right-3 top-3 flex gap-2 pt-[env(safe-area-inset-top)]">
            {clip.kind === "IMAGE" ? (
              <button type="button" className={round} aria-label="Edit: words, drawing, filters, crop" title="Edit" onClick={() => setEditing(true)} disabled={posting || blurring}>
                <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg>
              </button>
            ) : (
              <>
                {takes.length ? null : (
                  <button type="button" className={round} aria-label="Trim" title="Trim" onClick={() => setTrimming(true)} disabled={posting || blurring}>
                    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" /></svg>
                  </button>
                )}
                {/* (captions and labels over it, for a post: a story has none; a single take) */}
                {toStory || takes.length ? null : (
                  <button type="button" className={`${round} relative`} aria-label={clip.words?.length ? `Words on it: ${clip.words.length}` : "Add words: captions and labels"} title="Words" onClick={() => setWording(true)} disabled={posting || blurring}>
                    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 6h14M12 6v13M9 19h6" /></svg>
                    {clip.words?.length ? <span className="absolute -bottom-0.5 -right-0.5 min-w-5 rounded-full bg-white px-1 text-[0.6875rem] font-bold leading-5 text-black">{clip.words.length}</span> : null}
                  </button>
                )}
              </>
            )}
            {/* (a trimmed video is trimmed by the site: what is saved here is the whole recording) */}
            <button type="button" className={round} aria-label={clip.video?.trim ? "Save the whole recording to phone" : "Save to phone"} title={clip.video?.trim ? "Save the whole recording to phone" : "Save to phone"} onClick={() => void saveToPhone()}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14" /></svg>
            </button>
          </div>
        </div>
        {editing && clip.kind === "IMAGE" ? <PictureEditor picture={clip.base ?? clip.blob} start={clip.edits ?? null} onDone={edited} onCancel={() => setEditing(false)} /> : null}
        {wording && clip.kind === "VIDEO" ? (
          <VideoWordsEditor
            video={clip.blob}
            start={clip.words ?? []}
            onDone={(words) => {
              setClip({ ...clip, words: words.length ? words : undefined });
              setWording(false);
            }}
            onCancel={() => setWording(false)}
          />
        ) : null}
        {trimming && clip.kind === "VIDEO" ? (
          <VideoTrimmer
            video={clip.blob}
            start={clip.video ?? null}
            onDone={(edits) => {
              setClip({ ...clip, video: edits ?? undefined });
              setTrimming(false);
            }}
            onCancel={() => setTrimming(false)}
          />
        ) : null}
        <div className="rise-in mx-auto w-full max-w-xl flex-1 space-y-4 px-4 pb-8 pt-4">
          {blurring && clip.kind === "IMAGE" ? (
            <FaceBlur
              file={new File([clip.base ?? clip.blob], clip.name, { type: (clip.base ?? clip.blob).type })}
              onDone={(blurred) => {
                // (an edited picture: the faces are blurred in the picture as it was, and the edits made again over it)
                void (clip.edits ? renderEdited(blurred, clip.edits).catch(() => null) : Promise.resolve(null)).then((made) => {
                  setClip({ ...clip, blob: made ?? blurred, url: URL.createObjectURL(made ?? blurred), name: "picture.jpg", blurred: true, base: made ? blurred : undefined, edits: made ? clip.edits : undefined });
                  setBlurring(false);
                });
              }}
              onCancel={() => setBlurring(false)}
            />
          ) : blurring ? (
            <VideoBlur
              file={new File([clip.blob], clip.name, { type: clip.blob.type })}
              within={clip.video?.trim ?? null}
              onDone={(marked) => {
                setAreas(marked);
                setBlurring(false);
              }}
              onCancel={() => setBlurring(false)}
            />
          ) : toStory ? (
            <>
              <p className="kicker">{duet ? `A duet with ${duet.by}'s story` : "Your story"}</p>
              <div>
                <label htmlFor="story-words" className="label">Words on it (optional)</label>
                <input id="story-words" className="field" maxLength={STORY_TEXT_MAX} value={caption} onChange={(event) => setCaption(event.target.value)} />
              </div>
              <p className="text-sm">
                <button type="button" className="link" onClick={() => setBlurring(true)}>{clip.blurred || areas?.length ? "Blur more" : "Blur faces first"}</button>
              </p>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={forCloseFriends} onChange={(event) => setForCloseFriends(event.target.checked)} />
                <span>Close friends only <span className="block text-sm text-ink-soft">Only the people on your close friends list see it.</span></span>
              </label>
              <p className="hint">Up for a day, for {forCloseFriends ? "your close friends" : "the people who follow you"}; then it is gone.</p>
              {problem ? <p role="alert" className="error">{problem}</p> : null}
              <div className="flex gap-3">
                <button type="button" className="button min-h-12 flex-1" onClick={retake} disabled={posting}>Retake</button>
                <button type="button" className="button button-primary min-h-12 flex-[2]" onClick={() => void shareStory()} disabled={posting}>
                  {posting ? "Adding…" : "Add to your story"}
                </button>
              </div>
            </>
          ) : (
            <>
              {answer ? (
                <p className="flex items-start justify-between gap-3 rounded-lg border border-rule bg-surface p-3 text-sm" data-answering>
                  <span>Answering {answer.by}: <strong>{answer.summary}</strong></span>
                  <button type="button" className="link shrink-0" onClick={() => setAnswer(null)}>Remove</button>
                </p>
              ) : null}
              <div>
                <label htmlFor="clip-caption" className="label">What does it show?</label>
                <textarea id="clip-caption" className="field font-serif text-lg" rows={3} maxLength={LIMITS.clipCaption} value={caption} onChange={(event) => setCaption(event.target.value)} />
              </div>
              <div>
                <label htmlFor="clip-alt" className="label">Describe it for people who cannot see it (optional)</label>
                <input id="clip-alt" className="field" maxLength={LIMITS.altText} value={altText} onChange={(event) => setAltText(event.target.value)} placeholder={clip.kind === "IMAGE" ? "A crowd outside the station, under a red banner" : "Water running down the high street past the bakery"} />
              </div>
              <div>
                <label htmlFor="clip-place" className="label">Where? (town, city or neighbourhood, optional)</label>
                <input id="clip-place" className="field" list="clip-places" maxLength={80} value={place} onChange={(event) => setPlace(event.target.value)} autoComplete="address-level2" />
                <datalist id="clip-places">
                  {places.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>
              {/* (something chosen from the phone may have happened well before it is posted: when, as the reporter says,
                  starting from when the phone says it was made. Something just recorded happened now, and is not asked.) */}
              {clip.chosenAt ? (
                <div>
                  <label htmlFor="clip-when" className="label">When did it happen?</label>
                  <input id="clip-when" type="datetime-local" className="field" value={happened} onChange={(event) => setHappened(event.target.value)} />
                </div>
              ) : null}
              {/* (what it is about: the feed of the clips it goes in, lib/clips/genres.ts. Local is not chosen: it is its place) */}
              <fieldset>
                <legend className="label">What is it about? (optional)</legend>
                <div className="mt-1 flex flex-wrap gap-2">
                  {POSTABLE_GENRES.map((one) => (
                    <button key={one.id} type="button" aria-pressed={genre === one.id} onClick={() => setGenre((now) => (now === one.id ? null : one.id))} className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium ${genre === one.id ? "border-brand bg-brand text-on-brand" : "border-rule bg-raised"}`}>
                      <span aria-hidden="true">{one.emoji}</span>
                      {one.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              {/* (more takes, joined into one video when it is posted: lib/media/join-takes.ts) */}
              {clip.kind === "VIDEO" && clip.inApp && !toStory ? (
                <div className="rounded-lg border border-rule p-3 text-sm" data-takes={takes.length + 1}>
                  {takes.length ? (
                    <p>
                      Take {takes.length + 1}: joined with the {takes.length === 1 ? "one" : `${takes.length}`} before it into one video when it is posted ({lengthWords(takenSeconds + (clip.seconds ?? 0))} in all).{" "}
                      <button type="button" className="link" onClick={() => setTakes([])} disabled={posting}>Keep only this take</button>
                    </p>
                  ) : null}
                  {takes.length + 1 < TAKES_MAX && takenSeconds + (clip.seconds ?? 0) < CLIP_MAX_SECONDS - 1 && !clip.video && !clip.words?.length && !areas?.length ? (
                    <button
                      type="button"
                      className="button button-small mt-1"
                      disabled={posting}
                      onClick={() => {
                        setTakes([...takes, { blob: clip.blob, name: clip.name, seconds: clip.seconds ?? 0, recordedAt: clip.recordedAt }]);
                        retake();
                      }}
                    >
                      Add a take
                    </button>
                  ) : null}
                </div>
              ) : null}
              <p className="text-sm">
                {clip.kind === "IMAGE" ? (
                  <>
                    {clip.blurred ? "Faces are blurred in this picture. " : null}
                    <button type="button" className="link" onClick={() => setBlurring(true)}>{clip.blurred ? "Blur more" : "Blur faces first"}</button>
                  </>
                ) : takes.length ? (
                  <span className="text-ink-soft">Faces can be blurred in a single take: keep only this take to blur them.</span>
                ) : (
                  <>
                    {areas?.length ? `Faces will be blurred in ${areas.length === 1 ? "1 area" : `${areas.length} areas`} before it is shown. ` : null}
                    <button type="button" className="link" onClick={() => setBlurring(true)}>{areas?.length ? "Change the areas" : "Blur faces first"}</button>
                  </>
                )}
              </p>
              {problem ? <p role="alert" className="error">{problem}</p> : null}
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={sensitive} onChange={(event) => setSensitive(event.target.checked)} />
                <span>It shows injury, violence or death <span className="block text-sm text-ink-soft">Covered until each person chooses to see it.</span></span>
              </label>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={aiMade} onChange={(event) => setAiMade(event.target.checked)} />
                <span>Made or changed with AI <span className="block text-sm text-ink-soft">The clip says so wherever it is shown.</span></span>
              </label>
              {toStory ? null : (
                <>
                  <label className="flex items-start gap-3">
                    <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} />
                    <span>Post as &ldquo;Anonymous source&rdquo; <span className="block text-sm text-ink-soft">Your name and profile are not shown with it. Prosophic&apos;s moderators can still see who posted it.</span></span>
                  </label>
                  {place.trim() ? (
                    <label className="flex flex-wrap items-center justify-between gap-2">
                      <span>Show where it was made</span>
                      <select value={placeDelay} onChange={(event) => setPlaceDelay(Number(event.target.value) as PlaceDelay)} className="field w-auto py-1">
                        {PLACE_DELAYS.map((minutes) => <option key={minutes} value={minutes}>{PLACE_DELAY_WORDS[minutes]}</option>)}
                      </select>
                    </label>
                  ) : null}
                </>
              )}
              {/* ("On scene": how near the place it was recorded, worked out on this phone; only the distance is sent) */}
              {clip.inApp && clip.recordedAt ? (
                <label className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" checked={sayNear} onChange={(event) => setSayNear(event.target.checked)} />
                  <span>Say if I recorded it on scene <span className="block text-sm text-ink-soft">Your phone works out how far you are from the place above. Only the distance is sent, never where you are.</span></span>
                </label>
              ) : null}
              {(clip.edits && editKinds(clip.edits).length > 0) || clip.video || takes.length ? <p className="text-sm text-ink-soft">The post will say it was edited{takes.length ? " (joined from takes)" : ""}.</p> : null}
              <div className="flex gap-3">
                <button type="button" className="button min-h-12 flex-1" onClick={retake} disabled={posting}>Retake</button>
                <button type="button" className="button min-h-12 flex-1" onClick={() => void keepDraft()} disabled={posting}>Draft</button>
                <button type="button" className="button button-primary min-h-12 flex-[2]" onClick={() => void post()} disabled={posting}>
                  {posting ? "Posting…" : "Post"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- the camera
  const larger = range.native ? 1 : zoom;   // (a camera with a zoom of its own sends its picture already zoomed)
  const small = "flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-40";
  return (
    <div className="fixed inset-0 z-[60] touch-none select-none bg-black text-white" data-capture={recording ? "recording" : camera} data-facing={facing}>
      <div className="absolute inset-0 flex items-center justify-center" onPointerDown={fingerDown} onPointerMove={fingerMove} onPointerUp={fingerUp} onPointerCancel={fingerUp}>
        {/* The picture in its own shape, as large as the screen can hold all of it. The camera facing the person is
            shown as a mirror would show them (and recorded the right way round). */}
        {duet ? (
          <div className="h-full w-1/2 shrink-0" data-duet-of={duet.id}>
            <StoryFace ref={original} media={duet.media} text={duet.text} background={duet.background} muted loop />
          </div>
        ) : null}
        <div className="overflow-hidden" style={{ width: `min(${duet ? 50 : 100}vw, calc(100dvh * ${shape.width} / ${shape.height}))`, aspectRatio: `${shape.width} / ${shape.height}` }}>
          <video
            ref={preview}
            className="h-full w-full"
            style={{ transform: `scale(${facing === "user" ? -larger : larger}, ${larger})` }}
            playsInline
            muted
            aria-label="What the camera sees"
            onLoadedMetadata={sized}
            onResize={sized}
          />
        </div>
      </div>

      {/* the timer counting down to the picture */}
      {counting !== null ? (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center" role="timer" aria-live="assertive" aria-label={`Picture in ${counting}`}>
          <span key={counting} className="pop-in text-8xl font-bold tabular-nums drop-shadow-lg">{counting}</span>
        </p>
      ) : null}

      {/* (the rows of buttons let a finger between the buttons through to the picture) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 grid grid-cols-[1fr_auto_1fr] items-center p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        {/* (back to the screen it was opened from; Home, when it was opened from outside the app) */}
        <Link
          href="/"
          onClick={(event) => {
            if (window.history.length < 2) return;
            event.preventDefault();
            router.back();
          }}
          aria-label="Close the camera"
          title="Close"
          className={`${round} pointer-events-auto justify-self-start`}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </Link>
        {/* (while recording, how long it has been, from the moment it began: never how long is left) */}
        {recording ? (
          <p role="timer" aria-live="off" aria-label="Recording" className="pop-in flex items-center gap-2 rounded-full bg-red-600 px-3 py-1 font-mono text-sm font-semibold tabular-nums">
            <span className="recording-dot h-2 w-2 rounded-full bg-white" aria-hidden="true" />
            {clockOf(seconds)}
          </p>
        ) : toStory ? (
          <p className="rounded-full bg-black/45 px-3 py-1 text-sm font-semibold backdrop-blur">{duet ? `Duet with ${duet.by}` : "Your story"}</p>
        ) : (
          // (raw: nothing is added to what the camera sees; and, for when filming is not safe, sound alone)
          <div className="flex flex-col items-center gap-1.5">
            <p className="rounded-full bg-black/45 px-3 py-1 text-xs font-semibold backdrop-blur" title="No filters, effects or beauty tools: what the camera sees is what is recorded" data-raw>Raw: no filters or effects</p>
            <Link href="/capture/sound" className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-xs font-semibold backdrop-blur">
              <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
              Sound only
            </Link>
          </div>
        )}
        <div className="flex gap-2 justify-self-end">
          <button
            type="button"
            aria-label={timer ? `Timer: ${timer} seconds` : "Timer: off"}
            title={timer ? `Timer: ${timer} seconds` : "Timer"}
            className={`${round} pointer-events-auto relative ${timer ? "text-yellow-300" : ""}`}
            disabled={camera !== "ready" || recording || counting !== null}
            onClick={() => setTimer(TIMERS[(TIMERS.indexOf(timer) + 1) % TIMERS.length])}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="13" r="8" />
              <path d="M12 9v4l2.5 2.5M9 2h6" />
            </svg>
            {timer ? <span className="absolute -bottom-0.5 -right-0.5 min-w-5 rounded-full bg-yellow-300 px-1 text-[0.6875rem] font-bold leading-5 text-black">{timer}</span> : null}
          </button>
          {/* (only where there is a light to use: the screen, for the camera facing the person; a light of its own, for
              one that looks away. While the camera facing the person records, the flash has nothing to light.) */}
          {facing === "user" || torchable ? (
            <button type="button" aria-label="Flash" aria-pressed={flash} title={flash ? "Flash on" : "Flash off"} className={`${round} pointer-events-auto ${flash ? "text-yellow-300" : ""}`} disabled={camera !== "ready" || (recording && facing === "user")} onClick={toggleFlash}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill={flash ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12z" />
                {flash ? null : <path d="M3 3l18 18" />}
              </svg>
            </button>
          ) : null}
          <button type="button" aria-label="Switch between the front and back camera" title="Switch camera" className={`${round} pointer-events-auto`} disabled={recording || camera !== "ready"} onClick={turnRound}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2" />
              <path d="M20 4v4h-4M4 20v-4h4" />
            </svg>
          </button>
        </div>
      </div>

      {/* a tip while recording, one at a time; dismissed with a tap */}
      {recording && tips ? (
        <div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center px-6 pt-[env(safe-area-inset-top)]">
          <p className="pointer-events-auto flex items-center gap-2 rounded-full bg-black/55 py-1 pl-4 pr-1 text-sm backdrop-blur" role="status" data-tip>
            <span key={tip} className="pop-in">{RECORDING_TIPS[tip]}</span>
            <button type="button" aria-label="Hide the tips" title="Hide the tips" className="flex h-8 w-8 items-center justify-center rounded-full" onClick={() => setTips(false)}>
              <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </p>
        </div>
      ) : null}

      {/* the flash for the camera facing the person: the whole screen lit white for the moment of the picture */}
      {screenLight ? <span className="pointer-events-none absolute inset-0 z-10 bg-white" data-screen-light aria-hidden="true" /> : null}
      {/* a picture taken: the screen flashes white if the flash lit it, and blinks dark if not */}
      {shutter.count ? <span key={shutter.count} className={`pointer-events-none absolute inset-0 ${shutter.lit ? "camera-flash bg-white" : "camera-blink bg-black"}`} aria-hidden="true" /> : null}

      {camera === "refused" || camera === "none" ? (
        <div className="absolute inset-x-6 top-1/3 rounded-xl bg-black/70 p-5 text-center backdrop-blur" role="status">
          <p className="font-semibold">{camera === "refused" ? "Prosophic was not allowed to use the camera." : "No camera could be used on this device."}</p>
          {camera === "refused" ? <p className="mt-2 text-sm text-white/80">Allow the camera and the microphone for Prosophic in your phone&apos;s settings, then open this screen again.</p> : null}
        </div>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-4 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
        {problem ? <p role="alert" className="mx-6 rounded-xl bg-black/75 p-3 text-center text-sm backdrop-blur">{problem}</p> : null}
        {camera === "ready" || camera === "starting" ? (
          // (while a finger holds the button, the lock takes the zoom's place above it: two fingers on the picture still zoom)
          <div role="group" aria-label="Zoom" className={`pointer-events-auto flex items-center rounded-full bg-black/45 backdrop-blur ${recording && !locked ? "invisible" : ""}`}>
            <button type="button" aria-label="Zoom out" className={small} disabled={camera !== "ready" || zoomHeld || stepZoom(zoom, -1, range) === zoom} onClick={() => zoomTo(stepZoom(zoom, -1, range))}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M6 12h12" />
              </svg>
            </button>
            <span className="min-w-12 text-center text-sm font-semibold tabular-nums" aria-live="polite">{zoomLabel(zoom, range)}</span>
            <button type="button" aria-label="Zoom in" className={small} disabled={camera !== "ready" || zoomHeld || stepZoom(zoom, 1, range) === zoom} onClick={() => zoomTo(stepZoom(zoom, 1, range))}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M6 12h12M12 6v12" />
              </svg>
            </button>
          </div>
        ) : null}
        <div className="flex w-full items-center justify-around px-6">
          {viewerId ? (
          <button type="button" className="pointer-events-auto flex w-20 flex-col items-center gap-1 text-xs font-semibold" onClick={() => picker.current?.click()} disabled={recording}>
            <span className={round}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="M3 16l5-5 4 4 3-3 6 6" />
              </svg>
            </span>
            Upload
          </button>
          ) : (
            <Link href={SIGN_IN} className="pointer-events-auto flex w-20 flex-col items-center gap-1 text-center text-xs font-semibold">
              <span className={round}>
                <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="M3 16l5-5 4 4 3-3 6 6" />
                </svg>
              </span>
              Upload
            </Link>
          )}
          {viewerId ? (
          <span className="relative flex flex-col items-center">
            {/* while a finger holds the button: the lock above it, where the finger can go to leave it recording */}
            {recording && !locked ? (
              <span className="lock-hint pointer-events-none absolute -top-14 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 backdrop-blur" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="5" y="11" width="14" height="10" rx="2" />
                  <path d="M8 11V8a4 4 0 0 1 7.5-2" />
                </svg>
              </span>
            ) : null}
            <button
              type="button"
              aria-label={recording ? "Stop recording" : "Take a picture, or hold to record"}
              aria-pressed={recording}
              disabled={camera !== "ready"}
              data-shutter={recording ? (locked ? "locked" : "holding") : "ready"}
              className={`shutter pointer-events-auto flex h-20 w-20 touch-none items-center justify-center rounded-full border-4 border-white disabled:opacity-40 ${recording ? "shutter-recording" : ""}`}
              onPointerDown={(event) => {
                if (event.pointerType === "mouse" && event.button !== 0) return;
                event.currentTarget.setPointerCapture?.(event.pointerId);
                pressDown(event.pointerId, event.clientX, event.clientY);
              }}
              onPointerMove={(event) => pressMove(event.pointerId, event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())}
              onPointerUp={(event) => pressUp(event.pointerId)}
              onPointerCancel={(event) => pressUp(event.pointerId, true)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                if (!event.repeat) pressDown(`key ${event.key}`, 0, 0);
              }}
              onKeyUp={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                pressUp(`key ${event.key}`);
              }}
              onContextMenu={(event) => event.preventDefault()}
            >
              <span className={`shutter-inside ${recording ? (locked ? "h-7 w-7 rounded-md bg-red-600" : "h-14 w-14 rounded-full bg-red-600") : "h-16 w-16 rounded-full bg-white"}`} />
            </button>
          </span>
          ) : (
            <Link href={SIGN_IN} className="pointer-events-auto flex flex-col items-center gap-1 text-xs font-semibold">
              <span className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white">
                <span className="h-16 w-16 rounded-full bg-white" />
              </span>
              Sign in to record
            </Link>
          )}
          {duet ? <span className="w-20" aria-hidden="true" /> : (
          <Link href={toStory ? "/stories/new" : "/new"} className="pointer-events-auto flex w-20 flex-col items-center gap-1 text-center text-xs font-semibold">
            <span className={round}>
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 20h4l10-10-4-4L4 16z" />
                <path d="M13 7l4 4" />
              </svg>
            </span>
            {toStory ? "Words" : "Write a report"}
          </Link>
          )}
        </div>
      </div>

      <input
        ref={picker}
        type="file"
        accept={CHOOSABLE}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void choose(file);
        }}
      />
    </div>
  );
}

/** The turn at the camera: each request for it waits for the one before to have finished (see the camera's effect). */
let cameraTurn: Promise<void> = Promise.resolve();
