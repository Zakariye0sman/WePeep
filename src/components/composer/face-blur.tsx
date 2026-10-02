"use client";

// Blurring faces in a photo before it leaves the device. The reporter draws a box over each face (or lets the browser
// find them, where it can); those parts of the picture are replaced by coarse blocks, here, in the browser. The
// original never reaches the site: only the blurred picture is uploaded.
import { useCallback, useEffect, useRef, useState } from "react";

type Box = { x: number; y: number; width: number; height: number };

const LONGEST_SIDE = 2400;
const MIN_BOX = 12;

type DetectedFace = { boundingBox: { x: number; y: number; width: number; height: number } };
type FaceDetectorLike = new () => { detect(source: CanvasImageSource): Promise<DetectedFace[]> };

/** Replaces a part of the picture with blocks too coarse to recognise anyone by. */
function pixelate(context: CanvasRenderingContext2D, box: Box) {
  const blocks = 7;   // across the shorter side of the box
  const scale = blocks / Math.max(1, Math.min(box.width, box.height));
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(box.width * scale));
  small.height = Math.max(1, Math.round(box.height * scale));
  const smallContext = small.getContext("2d");
  if (!smallContext) return;
  smallContext.drawImage(context.canvas, box.x, box.y, box.width, box.height, 0, 0, small.width, small.height);
  context.save();
  context.imageSmoothingEnabled = false;
  context.drawImage(small, 0, 0, small.width, small.height, box.x, box.y, box.width, box.height);
  context.restore();
}

export function FaceBlur({ file, onDone, onCancel }: { file: File; onDone: (blurred: Blob) => void; onCancel: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const original = useRef<ImageBitmap | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [drawing, setDrawing] = useState<Box | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const canFindFaces = typeof window !== "undefined" && "FaceDetector" in window;

  // the picture, upright, at a size a phone can handle
  useEffect(() => {
    let gone = false;
    createImageBitmap(file, { imageOrientation: "from-image" })
      .then((bitmap) => {
        if (gone || !canvas.current) return;
        const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
        canvas.current.width = Math.round(bitmap.width * scale);
        canvas.current.height = Math.round(bitmap.height * scale);
        original.current = bitmap;
        canvas.current.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.current.width, canvas.current.height);
      })
      .catch(() => setProblem("This picture could not be opened here. You can still upload it without blurring."));
    return () => {
      gone = true;
    };
  }, [file]);

  // redraw: the picture, the parts already blurred, and the box being drawn
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context || !original.current) return;
    context.drawImage(original.current, 0, 0, element.width, element.height);
    for (const box of boxes) pixelate(context, box);
    if (drawing) {
      context.save();
      context.lineWidth = Math.max(2, element.width / 300);
      context.strokeStyle = "#ffffff";
      context.setLineDash([8, 6]);
      context.strokeRect(drawing.x, drawing.y, drawing.width, drawing.height);
      context.restore();
    }
  }, [boxes, drawing]);

  const pointOf = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    const element = event.currentTarget;
    const shown = element.getBoundingClientRect();
    return {
      x: Math.min(element.width, Math.max(0, ((event.clientX - shown.left) / shown.width) * element.width)),
      y: Math.min(element.height, Math.max(0, ((event.clientY - shown.top) / shown.height) * element.height)),
    };
  }, []);

  const boxFrom = (a: { x: number; y: number }, b: { x: number; y: number }): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });

  async function findFaces() {
    if (!canvas.current || !original.current) return;
    setFinding(true);
    setProblem(null);
    try {
      const Detector = (window as unknown as { FaceDetector: FaceDetectorLike }).FaceDetector;
      const element = canvas.current;
      const scale = element.width / original.current.width;
      const faces = await new Detector().detect(original.current);
      if (faces.length === 0) setProblem("No faces were found automatically. Draw a box over each face yourself.");
      // (a little wider than the face itself, so hair and ears go too)
      setBoxes((current) => [
        ...current,
        ...faces.map(({ boundingBox }) => {
          const pad = 0.2 * Math.max(boundingBox.width, boundingBox.height) * scale;
          const x = Math.max(0, boundingBox.x * scale - pad);
          const y = Math.max(0, boundingBox.y * scale - pad);
          return { x, y, width: Math.min(element.width - x, boundingBox.width * scale + 2 * pad), height: Math.min(element.height - y, boundingBox.height * scale + 2 * pad) };
        }),
      ]);
    } catch {
      setProblem("Faces could not be found automatically here. Draw a box over each face yourself.");
    } finally {
      setFinding(false);
    }
  }

  function finish() {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context || !original.current) return;
    // the final picture, without the dashed box
    context.drawImage(original.current, 0, 0, element.width, element.height);
    for (const box of boxes) pixelate(context, box);
    element.toBlob((blob) => (blob ? onDone(blob) : setProblem("The blurred picture could not be made. Please try again.")), "image/jpeg", 0.9);
  }

  return (
    <div className="rounded-lg border border-rule-strong bg-raised p-3">
      <p className="font-semibold">Blur faces</p>
      <p className="hint">Drag a box over each face. Only the blurred picture is uploaded; the original stays on your device.</p>
      <canvas
        ref={canvas}
        className="mt-2 h-auto max-h-[60vh] w-full touch-none rounded border border-rule object-contain"
        aria-label="The photo. Drag over a face to blur it."
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          dragStart.current = pointOf(event);
        }}
        onPointerMove={(event) => {
          if (dragStart.current) setDrawing(boxFrom(dragStart.current, pointOf(event)));
        }}
        onPointerUp={(event) => {
          if (!dragStart.current) return;
          const box = boxFrom(dragStart.current, pointOf(event));
          dragStart.current = null;
          setDrawing(null);
          if (box.width >= MIN_BOX && box.height >= MIN_BOX) setBoxes((current) => [...current, box]);
        }}
        onPointerCancel={() => {
          dragStart.current = null;
          setDrawing(null);
        }}
      />
      {problem ? <p role="alert" className="error mt-2">{problem}</p> : null}
      <p className="mt-2 text-sm" role="status">{boxes.length === 0 ? "Nothing blurred yet." : `${boxes.length} ${boxes.length === 1 ? "area" : "areas"} blurred.`}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {canFindFaces ? (
          <button type="button" className="button button-small" onClick={findFaces} disabled={finding}>
            {finding ? "Looking…" : "Find faces for me"}
          </button>
        ) : null}
        <button type="button" className="button button-small" onClick={() => setBoxes((current) => current.slice(0, -1))} disabled={boxes.length === 0}>Undo last</button>
        <button type="button" className="button button-small button-primary" onClick={finish} disabled={boxes.length === 0}>Use the blurred photo</button>
        <button type="button" className="button button-small button-quiet" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
