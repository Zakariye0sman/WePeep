"use client";

// Writing on a picture, drawing on it, and a filter, before it is posted (lib/media/picture-edits.ts). Words: "Aa", type,
// and they sit in the middle, to be dragged where they belong; a tap on them changes or removes them. Drawing: the pen,
// a colour, a finger. Filters: a row of the picture as each would make it. Crop: the part kept, of a shape or dragged
// by its corners, and the picture turned a quarter at a time; words and lines stay on their spots of the picture. Undo
// takes back the last change.
//
// What is made is the picture that is posted (`renderEdited`), and the post says it was edited. Until it is posted the
// picture as it was stays on the phone, so it can be edited again or the edits taken off (the camera,
// components/camera/capture.tsx). The words are drawn with the site's own type, in a box, so they can be read on any picture.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";

import {
  COLOURS,
  FILTERS,
  STROKES_MAX,
  TEXTS_MAX,
  TEXT_MAX,
  applyFilter,
  cropOfShape,
  filterMatrix,
  frameWidth,
  reframePoint,
  turnCrop,
  wholeCrop,
  type Crop,
  type EditKind,
  type FilterKey,
  type Frame,
  type Turn,
} from "@/lib/media/picture-edits";

/** Words on the picture: their middle, as a share of its width and height. */
export type Words = { id: number; text: string; x: number; y: number; colour: string };
/** A line drawn: its points (x, y pairs, shares of the width and height) and its thickness (a share of the width). */
export type Stroke = { colour: string; width: number; points: number[] };
/** `turn` and `crop`: how the picture is turned and the part kept (lib/media/picture-edits.ts); words and lines are placed in
 *  what is left. */
export type Edits = { words: Words[]; strokes: Stroke[]; filter: FilterKey; turn?: Turn; crop?: Crop | null };

export const NO_EDITS: Edits = { words: [], strokes: [], filter: "none", turn: 0, crop: null };

/** What was done, as an edited picture tells the site. */
export function editKinds(edits: Edits): EditKind[] {
  const kinds: EditKind[] = [];
  if (!wholeCrop(edits.crop)) kinds.push("crop");
  if (edits.words.some((words) => words.text.trim())) kinds.push("text");
  if (edits.strokes.length) kinds.push("drawing");
  if (edits.filter !== "none") kinds.push("filter");
  return kinds;
}

/** Whether nothing at all was done (turned the right way up is something, though the post does not tell of it). */
export const untouched = (edits: Edits): boolean => editKinds(edits).length === 0 && !edits.turn;

/** How tall words are, as a share of the picture's width; and the widest they may be. */
const WORD_SIZE = 0.06;
const WORD_WIDEST = 0.9;
/** The two thicknesses of the pen, as shares of the picture's width. */
const PENS = [0.008, 0.02] as const;

function fontOf(): string {
  return getComputedStyle(document.body).fontFamily || "sans-serif";
}

/** A canvas only for measuring words (one, made when first needed). */
let measurer: CanvasRenderingContext2D | null = null;
function measuring(): CanvasRenderingContext2D | null {
  if (!measurer && typeof document !== "undefined") measurer = document.createElement("canvas").getContext("2d");
  return measurer;
}

/** The most pixels a picture is made with (an iPhone draws nothing on a larger canvas): a larger one is made smaller. */
const LARGEST = 16_000_000;

/** The size words are drawn at, on a picture `width` wide: smaller when they would be wider than it allows. */
function wordSize(measure: CanvasRenderingContext2D, text: string, width: number): number {
  const size = width * WORD_SIZE;
  measure.font = `600 ${size}px ${fontOf()}`;
  const wide = measure.measureText(text).width + size * 0.7;
  return wide > width * WORD_WIDEST ? (size * width * WORD_WIDEST) / wide : size;
}

/** The box behind words: dark under light words, light under black ones. */
const boxBehind = (colour: string) => (colour === "#111111" ? "rgba(255, 255, 255, 0.85)" : "rgba(0, 0, 0, 0.55)");

const WHOLE: Crop = { x: 0, y: 0, width: 1, height: 1 };
/** The smallest part that may be kept, as a share of each side. */
const SMALLEST = 0.1;

/** The frame the edits are in: how the picture is turned, and the part kept. */
const frameOf = (edits: Edits): Frame => ({ turn: edits.turn ?? 0, crop: wholeCrop(edits.crop) ? null : (edits.crop ?? null) });

/** The size of the part kept, in the picture's own pixels. */
function keptSize(picture: { width: number; height: number }, frame: Frame): { width: number; height: number } {
  const crop = frame.crop ?? WHOLE;
  const [width, height] = frame.turn % 2 ? [picture.height, picture.width] : [picture.width, picture.height];
  return { width: crop.width * width, height: crop.height * height };
}

/** The picture turned and cropped as the frame says, filling a canvas of this size. */
function drawFramed(context: CanvasRenderingContext2D, bitmap: ImageBitmap, frame: Frame, width: number, height: number): void {
  const crop = frame.crop ?? WHOLE;
  const [fullWidth, fullHeight] = frame.turn % 2 ? [bitmap.height, bitmap.width] : [bitmap.width, bitmap.height];
  context.save();
  context.scale(width / (crop.width * fullWidth), height / (crop.height * fullHeight));
  context.translate(-crop.x * fullWidth, -crop.y * fullHeight);
  if (frame.turn === 1) {
    context.translate(bitmap.height, 0);
    context.rotate(Math.PI / 2);
  } else if (frame.turn === 2) {
    context.translate(bitmap.width, bitmap.height);
    context.rotate(Math.PI);
  } else if (frame.turn === 3) {
    context.translate(0, bitmap.width);
    context.rotate(-Math.PI / 2);
  }
  context.drawImage(bitmap, 0, 0);
  context.restore();
}

/** The picture as the editor shows it in a frame (no larger than a screen needs), as an address on this device. */
async function previewOf(bitmap: ImageBitmap, frame: Frame, longest = 2048): Promise<string> {
  const kept = keptSize(bitmap, frame);
  const scale = Math.min(1, longest / Math.max(kept.width, kept.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(kept.width * scale));
  canvas.height = Math.max(1, Math.round(kept.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  drawFramed(context, bitmap, frame, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((done, failed) => canvas.toBlob((made) => (made ? done(made) : failed(new Error("no picture"))), "image/jpeg", 0.9));
  return URL.createObjectURL(blob);
}

/**
 * The edits in another frame: each word and line on the same spot of the picture (`size`: the picture's own, the right
 * way up), a line as thick on it. Words that would be outside are kept at its edge.
 */
export function reframe(edits: Edits, to: Frame, size: { width: number; height: number }): Edits {
  const from = frameOf(edits);
  const thicker = frameWidth(from, size) / frameWidth(to, size);
  const edge = (value: number) => Math.min(1, Math.max(0, value));
  return {
    ...edits,
    turn: to.turn,
    crop: to.crop,
    strokes: edits.strokes.map((stroke) => {
      const points: number[] = [];
      for (let at = 0; at < stroke.points.length; at += 2) {
        const [x, y] = reframePoint(stroke.points[at], stroke.points[at + 1], from, to);
        points.push(round(x), round(y));
      }
      return { ...stroke, width: stroke.width * thicker, points };
    }),
    words: edits.words.map((words) => {
      const [x, y] = reframePoint(words.x, words.y, from, to);
      return { ...words, x: edge(round(x)), y: edge(round(y)) };
    }),
  };
}

/** The picture made: the one given, turned and cropped, with the filter, the drawing and the words, as a JPEG. */
export async function renderEdited(base: Blob, edits: Edits): Promise<Blob> {
  const bitmap = await createImageBitmap(base, { imageOrientation: "from-image" });
  const frame = frameOf(edits);
  const kept = keptSize(bitmap, frame);
  const scale = Math.min(1, Math.sqrt(LARGEST / (kept.width * kept.height)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(kept.width * scale));
  canvas.height = Math.max(1, Math.round(kept.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  const { width, height } = canvas;
  drawFramed(context, bitmap, frame, width, height);
  bitmap.close();
  if (edits.filter !== "none") {
    const pixels = context.getImageData(0, 0, width, height);
    applyFilter(pixels.data, edits.filter);
    context.putImageData(pixels, 0, 0);
  }
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const stroke of edits.strokes) {
    context.strokeStyle = stroke.colour;
    context.lineWidth = stroke.width * width;
    context.beginPath();
    for (let at = 0; at < stroke.points.length; at += 2) {
      const x = stroke.points[at] * width, y = stroke.points[at + 1] * height;
      if (at === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    if (stroke.points.length === 2) context.lineTo(stroke.points[0] * width + 0.1, stroke.points[1] * height);   // (a dot)
    context.stroke();
  }
  await document.fonts?.ready;
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const words of edits.words) {
    const text = words.text.trim();
    if (!text) continue;
    const size = wordSize(context, text, width);
    context.font = `600 ${size}px ${fontOf()}`;
    const wide = context.measureText(text).width + size * 0.7;
    const tall = size * 1.4;
    const x = words.x * width, y = words.y * height;
    context.fillStyle = boxBehind(words.colour);
    context.beginPath();
    if (typeof context.roundRect === "function") context.roundRect(x - wide / 2, y - tall / 2, wide, tall, size * 0.25);
    else context.rect(x - wide / 2, y - tall / 2, wide, tall);
    context.fill();
    context.fillStyle = words.colour;
    context.fillText(text, x, y + size * 0.04);
  }
  return new Promise((done, failed) => canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error("no picture"))), "image/jpeg", 0.92));
}

/** The filters, as SVG filters the preview uses (in sRGB, as the pixels are changed). */
function FilterDefinitions() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      {FILTERS.filter((filter) => filter.key !== "none").map((filter) => (
        <filter key={filter.key} id={`picture-filter-${filter.key}`} colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={filterMatrix(filter.key).join(" ")} />
        </filter>
      ))}
    </svg>
  );
}
const filterStyle = (key: FilterKey) => (key === "none" ? undefined : `url(#picture-filter-${key})`);

/** The shapes a crop can be given at once (width / height); 0: the whole picture. */
const SHAPES = [
  { key: "whole", label: "Whole", shape: 0 },
  { key: "square", label: "Square", shape: 1 },
  { key: "tall", label: "4:5", shape: 4 / 5 },
  { key: "wide", label: "16:9", shape: 16 / 9 },
] as const;

const CORNERS = {
  nw: "left-0 top-0 border-l-4 border-t-4 cursor-nwse-resize",
  ne: "right-0 top-0 border-r-4 border-t-4 cursor-nesw-resize",
  sw: "bottom-0 left-0 border-b-4 border-l-4 cursor-nesw-resize",
  se: "bottom-0 right-0 border-b-4 border-r-4 cursor-nwse-resize",
} as const;

/** The part of the picture to keep, over it (outside it, darker): dragged by its corners, or moved whole. */
function CropBox({ crop, onChange }: { crop: Crop; onChange: (crop: Crop) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const held = useRef<{ pointer: number; how: "move" | keyof typeof CORNERS; from: { x: number; y: number }; start: Crop } | null>(null);
  const spot = (event: PointerEvent) => {
    const rect = box.current!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };
  const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
  function down(event: PointerEvent<HTMLElement>, how: "move" | keyof typeof CORNERS) {
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    held.current = { pointer: event.pointerId, how, from: spot(event), start: crop };
  }
  function move(event: PointerEvent<HTMLElement>) {
    const now = held.current;
    if (!now || now.pointer !== event.pointerId) return;
    const at = spot(event);
    const [dx, dy, was] = [at.x - now.from.x, at.y - now.from.y, now.start];
    if (now.how === "move") return onChange({ ...was, x: between(was.x + dx, 0, 1 - was.width), y: between(was.y + dy, 0, 1 - was.height) });
    let [left, top, right, bottom] = [was.x, was.y, was.x + was.width, was.y + was.height];
    if (now.how === "nw" || now.how === "sw") left = between(left + dx, 0, right - SMALLEST);
    if (now.how === "ne" || now.how === "se") right = between(right + dx, left + SMALLEST, 1);
    if (now.how === "nw" || now.how === "ne") top = between(top + dy, 0, bottom - SMALLEST);
    if (now.how === "sw" || now.how === "se") bottom = between(bottom + dy, top + SMALLEST, 1);
    onChange({ x: left, y: top, width: right - left, height: bottom - top });
  }
  const up = (event: PointerEvent<HTMLElement>) => {
    if (held.current?.pointer === event.pointerId) held.current = null;
  };
  return (
    <div ref={box} className="absolute inset-0 touch-none" data-crop-box>
      <div
        role="group"
        aria-label="The part kept: drag it, or its corners"
        className="absolute cursor-move touch-none border-2 border-white/90"
        style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.width * 100}%`, height: `${crop.height * 100}%`, boxShadow: "0 0 0 100vmax rgba(0, 0, 0, 0.55)" }}
        onPointerDown={(event) => down(event, "move")}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {(Object.keys(CORNERS) as (keyof typeof CORNERS)[]).map((how) => (
          <span key={how} className={`absolute h-8 w-8 touch-none border-white ${CORNERS[how]}`} data-corner={how} onPointerDown={(event) => down(event, how)} />
        ))}
      </div>
    </div>
  );
}

type Tool = "words" | "draw" | "filter" | "crop" | null;

/** `onDone`: the edits made; the editor stays, saying it is making the picture, until that is done. */
export function PictureEditor({ picture, start, onDone, onCancel }: { picture: Blob; start: Edits | null; onDone: (edits: Edits) => Promise<void> | void; onCancel: () => void }) {
  /** The picture, read once; and as it is shown (turned and cropped as the edits say, or, while cropping, only turned). */
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [view, setView] = useState<string | null>(null);
  const shownUrl = useRef<string | null>(null);
  /** While cropping: how the picture is turned, and the part to keep (applied when the crop is left). */
  const [cropping, setCropping] = useState<{ turn: Turn; crop: Crop } | null>(null);
  const [making, setMaking] = useState(false);
  const [edits, setEdits] = useState<Edits>(start ?? NO_EDITS);
  const [history, setHistory] = useState<Edits[]>([]);
  const [tool, setTool] = useState<Tool>(null);
  const [colour, setColour] = useState<string>(COLOURS[0]);
  const [pen, setPen] = useState(0);
  const [writing, setWriting] = useState<{ id: number | null; text: string } | null>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [shown, setShown] = useState({ width: 0, height: 0 });
  const area = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drawing = useRef<{ id: number; stroke: Stroke } | null>(null);
  const dragging = useRef<{ id: number; pointer: number; moved: boolean; from: { x: number; y: number } } | null>(null);
  const made = useRef(Math.max(0, ...(start?.words ?? []).map((words) => words.id)));

  // the picture, read once (the right way up, as it was taken)
  useEffect(() => {
    let live = true;
    let read: ImageBitmap | null = null;
    createImageBitmap(picture, { imageOrientation: "from-image" }).then(
      (made) => {
        if (!live) return made.close();
        read = made;
        setBitmap(made);
      },
      () => undefined,
    );
    return () => {
      live = false;
      read?.close();
    };
  }, [picture]);

  // as it is shown: in the frame the edits are in, or, while cropping, the whole picture turned
  const shownKey = JSON.stringify(cropping ? { turn: cropping.turn, crop: null } : frameOf(edits));
  useEffect(() => {
    if (!bitmap) return;
    let live = true;
    previewOf(bitmap, JSON.parse(shownKey) as Frame).then(
      (url) => {
        if (!live) return URL.revokeObjectURL(url);
        if (shownUrl.current) URL.revokeObjectURL(shownUrl.current);
        shownUrl.current = url;
        setView(url);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [bitmap, shownKey]);
  useEffect(() => {
    const urls = shownUrl;
    return () => {
      if (urls.current) URL.revokeObjectURL(urls.current);
    };
  }, []);

  // the picture as large as the space allows, in its own shape
  useLayoutEffect(() => {
    const box = area.current;
    if (!box || !natural) return;
    const fit = () => {
      const scale = Math.min(box.clientWidth / natural.width, box.clientHeight / natural.height);
      setShown({ width: Math.floor(natural.width * scale), height: Math.floor(natural.height * scale) });
    };
    fit();
    const watching = new ResizeObserver(fit);
    watching.observe(box);
    return () => watching.disconnect();
  }, [natural]);

  function change(next: Edits) {
    setHistory((before) => [...before.slice(-30), edits]);
    setEdits(next);
  }
  function undo() {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory(history.slice(0, -1));
    setEdits(last);
  }

  /** Where a finger is on the picture, as shares of it. */
  function spotOf(event: PointerEvent): { x: number; y: number } {
    const box = stage.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)), y: Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)) };
  }

  // ---- drawing
  function drawDown(event: PointerEvent<HTMLDivElement>) {
    if (tool !== "draw" || drawing.current || edits.strokes.length >= STROKES_MAX) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const spot = spotOf(event);
    drawing.current = { id: event.pointerId, stroke: { colour, width: PENS[pen], points: [round(spot.x), round(spot.y)] } };
    setHistory((before) => [...before.slice(-30), edits]);
    setEdits({ ...edits, strokes: [...edits.strokes, drawing.current.stroke] });
  }
  function drawMove(event: PointerEvent<HTMLDivElement>) {
    const now = drawing.current;
    if (!now || now.id !== event.pointerId) return;
    const spot = spotOf(event);
    const points = now.stroke.points;
    const [lastX, lastY] = [points[points.length - 2], points[points.length - 1]];
    if (Math.hypot(spot.x - lastX, spot.y - lastY) < 0.004 || points.length >= 2000) return;
    now.stroke = { ...now.stroke, points: [...points, round(spot.x), round(spot.y)] };
    const stroke = now.stroke;
    setEdits((current) => ({ ...current, strokes: [...current.strokes.slice(0, -1), stroke] }));
  }
  function drawUp(event: PointerEvent<HTMLDivElement>) {
    if (drawing.current?.id === event.pointerId) drawing.current = null;
  }

  // ---- words: dragged, or tapped to be changed
  function wordsDown(event: PointerEvent<HTMLElement>, id: number) {
    if (tool === "draw") return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragging.current = { id, pointer: event.pointerId, moved: false, from: { x: event.clientX, y: event.clientY } };
  }
  function wordsMove(event: PointerEvent<HTMLElement>) {
    const now = dragging.current;
    if (!now || now.pointer !== event.pointerId) return;
    if (!now.moved && Math.hypot(event.clientX - now.from.x, event.clientY - now.from.y) < 6) return;
    if (!now.moved) {
      now.moved = true;
      setHistory((before) => [...before.slice(-30), edits]);
    }
    const spot = spotOf(event);
    setEdits((current) => ({ ...current, words: current.words.map((words) => (words.id === now.id ? { ...words, x: round(spot.x), y: round(spot.y) } : words)) }));
  }
  function wordsUp(event: PointerEvent<HTMLElement>) {
    const now = dragging.current;
    if (!now || now.pointer !== event.pointerId) return;
    dragging.current = null;
    if (!now.moved) {
      const words = edits.words.find((one) => one.id === now.id);
      if (words) {
        setColour(words.colour);
        setWriting({ id: words.id, text: words.text });
        setTool("words");
      }
    }
  }

  function keepWords() {
    if (!writing) return;
    const text = writing.text.trim().slice(0, TEXT_MAX);
    if (writing.id === null) {
      if (text && edits.words.length < TEXTS_MAX) change({ ...edits, words: [...edits.words, { id: (made.current += 1), text, x: 0.5, y: 0.5, colour }] });
    } else if (!text) {
      change({ ...edits, words: edits.words.filter((words) => words.id !== writing.id) });
    } else {
      change({ ...edits, words: edits.words.map((words) => (words.id === writing.id ? { ...words, text, colour } : words)) });
    }
    setWriting(null);
    setTool(null);
  }
  function removeWords() {
    if (writing?.id != null) change({ ...edits, words: edits.words.filter((words) => words.id !== writing.id) });
    setWriting(null);
    setTool(null);
  }

  /** The crop being made, applied (words and lines stay on their spots of the picture): the edits as they are then. */
  function settleCrop(): Edits {
    const made = cropping;
    setCropping(null);
    if (!made || !bitmap) return edits;
    const from = frameOf(edits);
    const to: Frame = { turn: made.turn, crop: wholeCrop(made.crop) ? null : made.crop };
    if (from.turn === to.turn && JSON.stringify(from.crop) === JSON.stringify(to.crop)) return edits;
    const next = reframe(edits, to, bitmap);
    change(next);
    return next;
  }

  const pick = (choice: Tool) => {
    if (writing) setWriting(null);
    const next = tool === choice ? null : choice;
    if (tool === "crop" && next !== "crop") settleCrop();
    if (next === "crop") setCropping({ turn: edits.turn ?? 0, crop: edits.crop ?? WHOLE });
    setTool(next);
    if (next === "words") setWriting({ id: null, text: "" });
  };

  const iconButton = (on: boolean) => `flex h-10 w-10 items-center justify-center rounded-full ${on ? "bg-white text-black" : "bg-white/15 text-white"} disabled:opacity-40`;
  const scale = shown.width || 1;
  const measure = measuring();

  return (
    <section className="fixed inset-0 z-[70] flex flex-col bg-black text-white" aria-label="Edit the picture" data-picture-editor>
      <FilterDefinitions />
      <div className="flex items-center justify-between gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" className={iconButton(false)} aria-label="Cancel" title="Cancel" onClick={onCancel}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <div className="flex items-center gap-1.5" role="toolbar" aria-label="Tools">
          <button type="button" className={iconButton(tool === "words")} aria-pressed={tool === "words"} aria-label="Words" title="Words" onClick={() => pick("words")} disabled={edits.words.length >= TEXTS_MAX && tool !== "words"}>
            <span className="text-lg font-bold leading-none">Aa</span>
          </button>
          <button type="button" className={iconButton(tool === "draw")} aria-pressed={tool === "draw"} aria-label="Draw" title="Draw" onClick={() => pick("draw")}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg>
          </button>
          <button type="button" className={iconButton(tool === "filter")} aria-pressed={tool === "filter"} aria-label="Filters" title="Filters" onClick={() => pick("filter")}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="9" cy="10" r="5" /><circle cx="15" cy="10" r="5" /><circle cx="12" cy="15" r="5" /></svg>
          </button>
          <button type="button" className={iconButton(tool === "crop")} aria-pressed={tool === "crop"} aria-label="Crop and turn" title="Crop and turn" onClick={() => pick("crop")} disabled={!bitmap}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2v14a2 2 0 0 0 2 2h14" /><path d="M2 6h14a2 2 0 0 1 2 2v14" /></svg>
          </button>
          <button type="button" className={iconButton(false)} aria-label="Undo" title="Undo" onClick={undo} disabled={history.length === 0}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
          </button>
        </div>
        <button
          type="button"
          className="rounded-full bg-white px-4 py-2 font-semibold text-black disabled:opacity-70"
          disabled={making}
          onClick={() => {
            const final = tool === "crop" ? settleCrop() : edits;
            setTool(null);
            setMaking(true);
            void Promise.resolve(onDone(final)).finally(() => setMaking(false));
          }}
        >
          {making ? "Making…" : "Done"}
        </button>
      </div>

      <div ref={area} className="relative min-h-0 flex-1">
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            ref={stage}
            className={`relative overflow-hidden ${tool === "draw" ? "touch-none" : ""}`}
            style={{ width: shown.width || undefined, height: shown.height || undefined }}
            onPointerDown={drawDown}
            onPointerMove={drawMove}
            onPointerUp={drawUp}
            onPointerCancel={drawUp}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- the picture just taken, still on this device */}
            <img
              src={view ?? undefined}
              alt="Your picture"
              draggable={false}
              className="block h-full w-full select-none"
              style={{ filter: filterStyle(edits.filter) }}
              onLoad={(event) => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            />
            {cropping ? <CropBox crop={cropping.crop} onChange={(crop) => setCropping({ ...cropping, crop })} /> : null}
            {natural && !cropping ? (
              <svg viewBox={`0 0 ${natural.width} ${natural.height}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
                {edits.strokes.map((stroke, at) => (
                  <polyline
                    key={at}
                    points={stroke.points.map((value, index) => (index % 2 ? value * natural.height : value * natural.width)).join(" ")}
                    fill="none"
                    stroke={stroke.colour}
                    strokeWidth={stroke.width * natural.width}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </svg>
            ) : null}
            {(cropping ? [] : edits.words).map((words) => {
              const size = measure ? wordSize(measure, words.text, scale) : scale * WORD_SIZE;
              return (
                <span
                  key={words.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Words: ${words.text}. Drag to move, tap to change.`}
                  className={`absolute touch-none select-none whitespace-nowrap font-semibold leading-none ${tool === "draw" ? "pointer-events-none" : "cursor-move"}`}
                  style={{ left: `${words.x * 100}%`, top: `${words.y * 100}%`, transform: "translate(-50%, -50%)", fontSize: size, padding: `${size * 0.2}px ${size * 0.35}px`, borderRadius: size * 0.25, color: words.colour, background: boxBehind(words.colour), lineHeight: 1 }}
                  onPointerDown={(event) => wordsDown(event, words.id)}
                  onPointerMove={wordsMove}
                  onPointerUp={wordsUp}
                  onPointerCancel={() => {
                    dragging.current = null;
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    setColour(words.colour);
                    setWriting({ id: words.id, text: words.text });
                    setTool("words");
                  }}
                >
                  {words.text}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      <div className="space-y-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {tool === "words" && writing ? (
          <div className="flex items-center gap-2">
            <input
              className="field min-w-0 flex-1 text-ink"
              aria-label="What to write on the picture"
              maxLength={TEXT_MAX}
              autoFocus
              value={writing.text}
              onChange={(event) => setWriting({ ...writing, text: event.target.value })}
              onKeyDown={(event) => event.key === "Enter" && keepWords()}
            />
            {writing.id !== null ? <button type="button" className="rounded-full px-3 py-2 font-semibold" onClick={removeWords}>Remove</button> : null}
            <button type="button" className="rounded-full bg-white px-4 py-2 font-semibold text-black" onClick={keepWords}>{writing.id === null ? "Add" : "Keep"}</button>
          </div>
        ) : null}
        {tool === "words" || tool === "draw" ? (
          <div className="flex items-center justify-center gap-3" role="radiogroup" aria-label="Colour">
            {COLOURS.map((one) => (
              <button
                key={one}
                type="button"
                role="radio"
                aria-checked={colour === one}
                aria-label={`Colour ${one}`}
                className={`h-8 w-8 rounded-full border-2 ${colour === one ? "border-white ring-2 ring-white/60" : "border-white/40"}`}
                style={{ background: one }}
                onClick={() => {
                  setColour(one);
                  if (writing?.id != null) setEdits({ ...edits, words: edits.words.map((words) => (words.id === writing.id ? { ...words, colour: one } : words)) });
                }}
              />
            ))}
            {tool === "draw" ? (
              <button type="button" className="ml-2 rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold" onClick={() => setPen(pen === 0 ? 1 : 0)} aria-label={pen === 0 ? "Thin pen" : "Thick pen"}>
                {pen === 0 ? "Thin" : "Thick"}
              </button>
            ) : null}
          </div>
        ) : null}
        {tool === "crop" && cropping ? (
          <div className="flex flex-wrap items-center justify-center gap-2" data-crop-controls>
            <button type="button" className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold" onClick={() => setCropping({ turn: ((cropping.turn + 1) % 4) as Turn, crop: turnCrop(cropping.crop) })}>
              <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 4v6h-6" /><path d="M20.5 15a9 9 0 1 1-2.1-9.4L21 10" /></svg>
              Turn
            </button>
            {SHAPES.map((shape) => (
              <button key={shape.key} type="button" className="rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold" onClick={() => bitmap && setCropping({ ...cropping, crop: shape.shape ? cropOfShape(shape.shape, bitmap, cropping.turn) : WHOLE })}>
                {shape.label}
              </button>
            ))}
          </div>
        ) : null}
        {tool === "filter" ? (
          <div className="flex gap-3 overflow-x-auto pb-1" role="radiogroup" aria-label="Filter">
            {FILTERS.map((filter) => (
              <button key={filter.key} type="button" role="radio" aria-checked={edits.filter === filter.key} className="flex shrink-0 flex-col items-center gap-1 text-xs font-semibold" onClick={() => edits.filter !== filter.key && change({ ...edits, filter: filter.key })}>
                {/* eslint-disable-next-line @next/next/no-img-element -- the picture just taken, still on this device */}
                <img src={view ?? undefined} alt="" className={`h-16 w-16 rounded-lg object-cover ${edits.filter === filter.key ? "ring-2 ring-white" : ""}`} style={{ filter: filterStyle(filter.key) }} />
                {filter.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

const round = (value: number) => Math.round(value * 1000) / 1000;
