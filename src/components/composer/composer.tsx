"use client";

// Writing a post. Three steps on one page, each a thumb-sized action:
//   1. Write it (and add any photo, video or document).
//   2. Mark which sentences are claims, and attach evidence to each.
//   3. Publish.
// A sentence that is not marked is just text. A marked sentence gets a badge, and the evidence attached to it is what
// carries the post into the wide feeds.
import { useEffect, useMemo, useRef, useState, useTransition } from "react";

import { publishPost } from "@/app/actions";
import { EvidenceRows, newRow, rowAsInput, type EvidenceRow } from "@/components/composer/evidence-rows";
import { FaceBlur } from "@/components/composer/face-blur";
import { ACCEPTED_FILES, uploadFile, uploadStatus, type BlurArea, type Uploaded } from "@/components/composer/upload";
import { VideoBlur } from "@/components/composer/video-blur";
import { POST_TYPE_LABEL } from "@/lib/format";
import { LIMITS, POST_TYPES, type PostType } from "@/lib/posts/input";
import { splitSentences } from "@/lib/text";

type Attached = Uploaded & { name: string; blurred: boolean };

export type ComposerProps = {
  initialType: PostType;
  /** The post being answered, when this is a reply. */
  replyTo: { id: string; summary: string } | null;
  /** The claim being challenged, when this reply is a challenge. */
  challenge: { claimId: string; text: string } | null;
  places: string[];
  topics: string[];
  homePlace: string | null;
  /** A news article the post is about ("Discuss this story" on the News page): offered as evidence for each claim. */
  about: { url: string; title: string } | null;
};

const TYPE_HELP: Record<PostType, string> = {
  REPORT: "Something you saw or found out. Say what happened, where and when.",
  FOOTAGE: "A photo or video you took, with a line on what it shows.",
  LOCAL_ISSUE: "Something in your town or neighbourhood that people there should know about.",
  DEBATE: "An argument on a topic. It rises by the evidence behind its claims.",
};

export function Composer({ initialType, replyTo, challenge, places, topics, homePlace, about: aboutStory }: ComposerProps) {
  const isReply = Boolean(replyTo);
  const [type, setType] = useState<PostType>(isReply ? "DEBATE" : initialType);
  const [headline, setHeadline] = useState("");
  const [body, setBody] = useState("");
  const [step, setStep] = useState<"write" | "claims">("write");
  /** Marked claims, by the sentence's own words; each with its evidence. */
  const [marked, setMarked] = useState<Record<string, EvidenceRow[]>>({});
  const [place, setPlace] = useState(homePlace ?? "");
  const [topic, setTopic] = useState("");
  const [eventAt, setEventAt] = useState("");
  const [exact, setExact] = useState<{ latitude: number; longitude: number } | null>(null);
  const [exactProblem, setExactProblem] = useState<string | null>(null);
  const [media, setMedia] = useState<Attached[]>([]);
  /** A photo or a video picked, waiting at the face-blur step before it is uploaded. */
  const [pending, setPending] = useState<{ file: File; kind: "photo" | "video" } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProblem, setUploadProblem] = useState<string | null>(null);
  const [explanation, setExplanation] = useState("");
  const [counter, setCounter] = useState<EvidenceRow[]>(() => (challenge ? [newRow({ type: "OFFICIAL_RECORD" })] : []));
  const [about, setAbout] = useState(aboutStory);
  const [result, setResult] = useState<{ error?: string; field?: string }>({});
  const [publishing, startPublishing] = useTransition();
  const picker = useRef<HTMLInputElement>(null);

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

  async function send(file: Blob, name: string, blurred: boolean, blurAreas?: BlurArea[]) {
    setUploading(true);
    setUploadProblem(null);
    try {
      const saved = await uploadFile(file, { name, faceBlurApplied: blurred && !blurAreas, blurAreas });
      setMedia((current) => [...current, { ...saved, name, blurred }]);
    } catch (error) {
      setUploadProblem((error as Error).message);
    } finally {
      setUploading(false);
    }
  }

  // a video whose faces the site is blurring: asked after every few seconds until it is ready (or could not be done)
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
              ? "Faces could not be blurred in that video, so it has been deleted and nothing was published. You can try again, or choose a different video."
              : "That video is no longer on the site. Please add it again.",
          );
        }
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [blurring]);

  function askForPosition() {
    setExactProblem(null);
    if (!("geolocation" in navigator)) return setExactProblem("This device cannot give a position.");
    navigator.geolocation.getCurrentPosition(
      (position) => setExact({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      () => setExactProblem("The position was not shared. Nothing was stored."),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  function publish() {
    setResult({});
    const origin = window.location.origin;
    const rows = (list: EvidenceRow[]) => list.map((row) => rowAsInput(row, origin)).filter((row) => row !== null);
    // each marked sentence, where it sits in the text as it will be stored
    const seen = new Set<string>();
    const claims = sentences
      .filter((sentence) => sentence.text in marked && !seen.has(sentence.text) && seen.add(sentence.text))
      .map((sentence) => ({ start: sentence.start, end: sentence.end, evidence: rows(marked[sentence.text]) }));
    const happened = eventAt ? new Date(eventAt) : null;
    const payload = {
      type,
      headline: headline.trim() || undefined,
      body: text,
      eventAt: happened && !Number.isNaN(happened.getTime()) ? happened.toISOString() : undefined,
      place: !isReply && place.trim() ? place.trim() : undefined,
      precise: !isReply && exact ? exact : undefined,
      topic: !isReply && type === "DEBATE" && topic.trim() ? topic.trim() : undefined,
      parentId: replyTo?.id,
      challenge: challenge ? { claimId: challenge.claimId, explanation: explanation.trim(), evidence: rows(counter) } : undefined,
      mediaIds: media.map((file) => file.id),
      links: about && !isReply ? [{ url: about.url, title: about.title }] : [],
      claims,
    };
    startPublishing(async () => {
      const outcome = await publishPost(payload);
      if (outcome?.error) {
        setResult(outcome);
        if (outcome.field && outcome.field !== "claims" && outcome.field !== "challenge") setStep("write");
      }
    });
  }

  const canContinue = text.length > 0 && !uploading && !pending && !blurring && (!challenge || explanation.trim().length > 0);

  return (
    <div className="max-w-2xl">
      {replyTo ? (
        <p className="rounded-lg border border-rule bg-surface p-3 text-sm">
          Replying to: <strong>{replyTo.summary}</strong>
        </p>
      ) : null}
      {challenge ? (
        <p className="mt-3 rounded-lg border border-rule-strong bg-raised p-3 text-sm">
          You are challenging this claim: <q className="font-serif text-base">{challenge.text}</q>
        </p>
      ) : null}

      {about ? (
        <p className="mt-3 rounded-lg border border-rule bg-surface p-3 text-sm">
          About the news story: <strong>{about.title}</strong>. It will be linked from your post, and you can attach it as evidence to a claim in the next step.{" "}
          <button type="button" className="link" onClick={() => setAbout(null)}>Remove</button>
        </p>
      ) : null}

      <ol className="mt-4 flex gap-2 text-sm font-semibold" aria-label="Steps">
        <li className={step === "write" ? "text-ink" : "text-ink-soft"} aria-current={step === "write" ? "step" : undefined}>1. Write</li>
        <li aria-hidden="true" className="text-ink-soft">→</li>
        <li className={step === "claims" ? "text-ink" : "text-ink-soft"} aria-current={step === "claims" ? "step" : undefined}>2. Mark claims and add evidence</li>
      </ol>

      {step === "write" ? (
        <div className="mt-4 space-y-5">
          {!isReply ? (
            <fieldset>
              <legend className="label">What are you posting?</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {POST_TYPES.map((kind) => (
                  <button key={kind} type="button" className="button" aria-pressed={type === kind} onClick={() => setType(kind)}>
                    {POST_TYPE_LABEL[kind]}
                  </button>
                ))}
              </div>
              <p className="hint mt-2">{TYPE_HELP[type]}</p>
            </fieldset>
          ) : null}

          {!isReply ? (
            <div>
              <label htmlFor="headline" className="label">Headline{type === "REPORT" || type === "LOCAL_ISSUE" ? "" : " (optional)"}</label>
              <input id="headline" className="field" maxLength={LIMITS.headline} value={headline} onChange={(event) => setHeadline(event.target.value)} aria-invalid={result.field === "headline" || undefined} />
            </div>
          ) : null}

          <div>
            <label htmlFor="body" className="label">{isReply ? "Your reply" : type === "FOOTAGE" ? "What does it show?" : "What happened?"}</label>
            <textarea id="body" className="field font-serif text-lg" rows={8} maxLength={LIMITS.body} value={body} onChange={(event) => setBody(event.target.value)} aria-invalid={result.field === "body" || undefined} />
            <p className="hint mt-1">Write in full sentences. In the next step you choose which of them are claims of fact.</p>
          </div>

          {challenge ? (
            <div>
              <label htmlFor="explanation" className="label">What does your evidence show, and why does that contradict the claim?</label>
              <textarea id="explanation" className="field" rows={3} maxLength={LIMITS.note} value={explanation} onChange={(event) => setExplanation(event.target.value)} />
            </div>
          ) : null}

          <fieldset>
            <legend className="label">Photos, video, documents{type === "FOOTAGE" && !isReply ? "" : " (optional)"}</legend>
            {media.length ? (
              <ul className="mb-2 space-y-1 text-sm">
                {media.map((file) => (
                  <li key={file.id} className="flex items-center justify-between gap-2 rounded border border-rule bg-raised px-3 py-2">
                    <span className="min-w-0 truncate">
                      {file.name}
                      {file.status === "PROCESSING" ? " (blurring faces: this takes a minute or two, and you can keep writing)" : file.blurred ? " (faces blurred)" : ""}
                    </span>
                    <button type="button" className="link shrink-0 text-sm" onClick={() => setMedia((current) => current.filter((other) => other.id !== file.id))}>Remove</button>
                  </li>
                ))}
              </ul>
            ) : null}
            {pending ? (
              <div className="space-y-2">
                {pending.kind === "photo" ? (
                  <FaceBlur
                    file={pending.file}
                    onDone={(blurred) => {
                      const name = pending.file.name;
                      setPending(null);
                      void send(blurred, name, true);
                    }}
                    onCancel={() => setPending(null)}
                  />
                ) : (
                  <VideoBlur
                    file={pending.file}
                    onDone={(areas) => {
                      const { file } = pending;
                      setPending(null);
                      void send(file, file.name, true, areas);
                    }}
                    onCancel={() => setPending(null)}
                  />
                )}
                <button
                  type="button"
                  className="button button-small"
                  onClick={() => {
                    const { file } = pending;
                    setPending(null);
                    void send(file, file.name, false);
                  }}
                >
                  Upload without blurring
                </button>
              </div>
            ) : (
              <button type="button" className="button" onClick={() => picker.current?.click()} disabled={uploading || media.length >= LIMITS.media}>
                {uploading ? "Uploading…" : "Add a photo, video or PDF"}
              </button>
            )}
            <input
              ref={picker}
              type="file"
              accept={ACCEPTED_FILES}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                setUploadProblem(null);
                // a photo or a video is offered the face-blur step first; a document is uploaded at once
                if (file.type.startsWith("image/") && file.type !== "image/gif") setPending({ file, kind: "photo" });
                else if (file.type.startsWith("video/") || /\.(mp4|m4v|mov|webm)$/i.test(file.name)) setPending({ file, kind: "video" });
                else void send(file, file.name, false);
              }}
            />
            {uploadProblem ? <p role="alert" className="error mt-2">{uploadProblem}</p> : null}
            <p className="hint mt-2">Location, time and device details are removed from every file before it is published. You can blur faces in a photo or a video before it is published.</p>
          </fieldset>

          {!isReply ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="place" className="label">Where? (town, city or neighbourhood{type === "LOCAL_ISSUE" ? "" : ", optional"})</label>
                  <input id="place" className="field" list="known-places" maxLength={80} value={place} onChange={(event) => setPlace(event.target.value)} autoComplete="address-level2" aria-invalid={result.field === "place" || undefined} />
                  <datalist id="known-places">
                    {places.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="eventAt" className="label">When did it happen? (optional)</label>
                  <input id="eventAt" type="datetime-local" className="field" value={eventAt} onChange={(event) => setEventAt(event.target.value)} aria-invalid={result.field === "eventAt" || undefined} />
                </div>
              </div>

              <div className="rounded-lg border border-rule p-3">
                <p className="font-semibold">Exact position: {exact ? "shared for this post" : "not shared"}</p>
                <p className="hint">By default a post says only the town or neighbourhood. Share an exact position only if it is safe for you to do so.</p>
                {exact ? (
                  <p className="mt-2 text-sm">
                    {exact.latitude.toFixed(4)}, {exact.longitude.toFixed(4)}{" "}
                    <button type="button" className="link" onClick={() => setExact(null)}>Do not share it</button>
                  </p>
                ) : (
                  <button type="button" className="button button-small mt-2" onClick={askForPosition}>Share my exact position for this post</button>
                )}
                {exactProblem ? <p role="alert" className="error mt-2">{exactProblem}</p> : null}
              </div>

              {type === "DEBATE" ? (
                <div>
                  <label htmlFor="topic" className="label">Topic (optional)</label>
                  <input id="topic" className="field" list="known-topics" maxLength={80} value={topic} onChange={(event) => setTopic(event.target.value)} />
                  <datalist id="known-topics">
                    {topics.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
              ) : null}
            </>
          ) : null}

          {result.error ? <p role="alert" className="error">{result.error}</p> : null}
          <button type="button" className="button button-primary w-full sm:w-auto" disabled={!canContinue} onClick={() => setStep("claims")}>
            Next: mark claims
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          <div>
            <h2 className="label">Tap each sentence that is a claim of fact</h2>
            <p className="hint">A claim is something that could be shown to be true or false. Opinions and questions are not claims: leave them unmarked.</p>
            <ul className="mt-3 space-y-2">
              {sentences.map((sentence, index) => {
                const on = sentence.text in marked;
                return (
                  <li key={`${sentence.start}-${index}`}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(sentence.text)}
                      className={`w-full rounded-lg border p-3 text-left font-serif text-lg ${on ? "border-brand bg-raised" : "border-rule bg-surface"}`}
                    >
                      <span className="kicker mb-1 block">{on ? "Claim (tap to unmark)" : "Not a claim (tap to mark)"}</span>
                      {sentence.text}
                    </button>
                    {on ? (
                      <div className="ml-3 mt-2 border-l-2 border-brand pl-3">
                        {marked[sentence.text].length === 0 ? (
                          <p className="mb-2 text-sm text-ink-soft">No evidence yet: this claim will show as Unsupported until some is attached, by you or by anyone else.</p>
                        ) : null}
                        {about && !marked[sentence.text].some((row) => row.url.trim() === about.url) ? (
                          <button
                            type="button"
                            className="button button-small mb-2"
                            onClick={() => setMarked((current) => ({ ...current, [sentence.text]: [...current[sentence.text], newRow({ url: about.url, title: about.title, type: "NEWS_ARTICLE" })] }))}
                          >
                            + Attach the news story as evidence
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
              <legend className="label">Your evidence against the claim you are challenging</legend>
              <p className="hint mb-2">A challenge needs at least one piece of counter-evidence.</p>
              <EvidenceRows idPrefix="counter" rows={counter} onChange={setCounter} noteLabel="What does this piece show? (optional)" />
            </fieldset>
          ) : null}

          <p className="text-sm" role="status">
            {claimCount === 0 ? "No claims marked. The post will be published, but it will not be carried into the wide feeds." : `${claimCount} ${claimCount === 1 ? "claim" : "claims"} marked.`}
          </p>
          {result.error ? <p role="alert" className="error">{result.error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="button" onClick={() => setStep("write")} disabled={publishing}>Back to the text</button>
            <button type="button" className="button button-primary" onClick={publish} disabled={publishing}>
              {publishing ? "Publishing…" : isReply ? "Publish reply" : "Publish"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
