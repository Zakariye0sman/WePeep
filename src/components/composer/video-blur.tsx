"use client";

// Blurring faces in a video. The reporter marks each face on a frame; the areas go with the video and the site makes
// the blurred copy (lib/media/blur-video.ts). The preview here shows the areas exactly as they will look. They stay
// where they are drawn for the whole video, so the reporter goes through it and checks every face stays covered.
import { useCallback, useEffect, useRef, useState } from "react";

import { canFindFaces, facesIn, outline, pixelate, useBoxDrawing, type Box } from "@/components/composer/blur-tools";

const LONGEST_SIDE = 1280;
/** As on the site (lib/media/blur-video.ts), so the preview is what will be published. */
const BLOCKS = 5;
const MAX_SECONDS = 180;

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** `onDone` is given the areas as fractions of the picture (0 to 1), the right way up. */
export function VideoBlur({ file, onDone, onCancel }: { file: File; onDone: (areas: Box[]) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [ready, setReady] = useState(false);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const { drawing, handlers } = useBoxDrawing((box) => setBoxes((current) => [...current, box]));
  const tooLong = duration > MAX_SECONDS + 1;

  // the video, straight from the device: nothing has been uploaded yet
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const url = URL.createObjectURL(file);
    element.muted = true;
    element.src = url;
    return () => {
      element.pause();
      element.removeAttribute("src");
      element.load();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // the frame on show, with the marked areas as they will look, and the box being drawn
  const draw = useCallback(() => {
    const element = canvas.current;
    const source = video.current;
    const context = element?.getContext("2d");
    if (!element || !source || !context || source.readyState < 2) return;
    context.drawImage(source, 0, 0, element.width, element.height);
    for (const box of boxes) pixelate(context, box, BLOCKS);
    if (drawing) outline(context, drawing);
  }, [boxes, drawing]);

  useEffect(() => {
    if (!playing) {
      draw();
      return;
    }
    // playing: every frame, as it is shown
    let frame = requestAnimationFrame(function step() {
      draw();
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, draw]);

  async function findFaces() {
    const element = canvas.current;
    const source = video.current;
    if (!element || !source) return;
    source.pause();
    setFinding(true);
    setProblem(null);
    try {
      const faces = await facesIn(source, element.width / source.videoWidth, element);
      if (faces.length === 0) setProblem("No faces were found automatically in this frame. Draw a box over each face yourself.");
      setBoxes((current) => [...current, ...faces]);
    } catch {
      setProblem("Faces could not be found automatically here. Draw a box over each face yourself.");
    } finally {
      setFinding(false);
    }
  }

  function finish() {
    const element = canvas.current;
    if (!element) return;
    video.current?.pause();
    onDone(boxes.map((box) => ({ x: box.x / element.width, y: box.y / element.height, width: box.width / element.width, height: box.height / element.height })));
  }

  return (
    <div className="rounded-lg border border-rule-strong bg-raised p-3">
      <p className="font-semibold">Blur faces</p>
      <p className="hint">
        Drag a box over each face. A box stays where you draw it for the whole video, so play it through or move the slider and check that every face stays covered; add a box wherever someone moves out of one.
      </p>
      <video
        ref={video}
        muted
        playsInline
        preload="auto"
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        onLoadedMetadata={(event) => {
          const source = event.currentTarget;
          const element = canvas.current;
          if (element && source.videoWidth && source.videoHeight) {
            const scale = Math.min(1, LONGEST_SIDE / Math.max(source.videoWidth, source.videoHeight));
            element.width = Math.round(source.videoWidth * scale);
            element.height = Math.round(source.videoHeight * scale);
          }
          setDuration(Number.isFinite(source.duration) ? source.duration : 0);
          source.currentTime = Number.isFinite(source.duration) ? Math.min(0.1, source.duration / 2) : 0;
        }}
        onLoadedData={() => {
          setReady(true);
          draw();
        }}
        onSeeked={draw}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() =>
          setProblem("This video cannot be shown in this browser, so faces cannot be marked here. Phones sometimes record in a format only they can play: try your phone's own browser, or upload it without blurring.")
        }
      />
      <canvas
        ref={canvas}
        className="mt-2 h-auto max-h-[60vh] w-full touch-none rounded border border-rule bg-black object-contain"
        aria-label="A frame of the video. Drag over a face to blur it."
        {...handlers}
        onPointerDown={(event) => {
          video.current?.pause();
          handlers.onPointerDown(event);
        }}
      />
      {duration > 0 ? (
        <div className="mt-2 flex items-center gap-3">
          <button type="button" className="button button-small" disabled={!ready} onClick={() => (playing ? video.current?.pause() : void video.current?.play().catch(() => undefined))}>
            {playing ? "Pause" : "Play preview"}
          </button>
          <input
            type="range"
            className="min-w-0 flex-1"
            min={0}
            max={duration}
            step={0.04}
            value={Math.min(time, duration)}
            disabled={!ready}
            aria-label="Position in the video"
            onChange={(event) => {
              const at = Number(event.target.value);
              if (video.current) video.current.currentTime = at;
              setTime(at);
            }}
          />
          <span className="shrink-0 text-sm tabular-nums text-ink-soft">{clock(time)} / {clock(duration)}</span>
        </div>
      ) : null}
      {tooLong ? <p role="alert" className="error mt-2">Faces can be blurred in videos up to {MAX_SECONDS / 60} minutes long. Trim it on your phone first, or upload it without blurring.</p> : null}
      {problem ? <p role="alert" className="error mt-2">{problem}</p> : null}
      <p className="mt-2 text-sm" role="status">{boxes.length === 0 ? "Nothing marked yet." : `${boxes.length} ${boxes.length === 1 ? "area" : "areas"} will be blurred.`}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {canFindFaces() ? (
          <button type="button" className="button button-small" onClick={findFaces} disabled={finding || !ready}>
            {finding ? "Looking…" : "Find faces in this frame"}
          </button>
        ) : null}
        <button type="button" className="button button-small" onClick={() => setBoxes((current) => current.slice(0, -1))} disabled={boxes.length === 0}>Undo last</button>
        <button type="button" className="button button-small button-primary" onClick={finish} disabled={boxes.length === 0 || !ready || tooLong}>Blur these areas and upload</button>
        <button type="button" className="button button-small button-quiet" onClick={onCancel}>Cancel</button>
      </div>
      <p className="hint mt-2">
        To blur a video, it is sent to the site as it is; the site makes the blurred copy, deletes the unblurred one straight away, and shows only the blurred one. If even that is too risky, blur the video on your phone before uploading it.
      </p>
    </div>
  );
}
