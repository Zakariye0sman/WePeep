// What the photo and the video face-blur steps share: drawing boxes over a picture with a finger or a mouse, finding
// faces where the browser can, and covering a part of the picture with coarse blocks.
import { useRef, useState } from "react";

/** In the canvas's own pixels. */
export type Box = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };

/** A box smaller than this (a tap, not a drag) is not kept. */
export const MIN_BOX = 12;

type DetectedFace = { boundingBox: { x: number; y: number; width: number; height: number } };
type FaceDetectorLike = new () => { detect(source: ImageBitmapSource): Promise<DetectedFace[]> };

/** Whether this browser can look for faces itself (some can; the reporter can always draw the boxes). */
export const canFindFaces = () => typeof window !== "undefined" && "FaceDetector" in window;

/** Replaces a part of the picture with blocks too coarse to recognise anyone by: `blocks` across its shorter side. */
export function pixelate(context: CanvasRenderingContext2D, box: Box, blocks = 7) {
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

/** The dashed outline of the box being drawn. */
export function outline(context: CanvasRenderingContext2D, box: Box) {
  context.save();
  context.lineWidth = Math.max(2, context.canvas.width / 300);
  context.strokeStyle = "#ffffff";
  context.setLineDash([8, 6]);
  context.strokeRect(box.x, box.y, box.width, box.height);
  context.restore();
}

/**
 * The faces the browser finds in `source`, as boxes on a canvas `scale` times its size, each a little wider than the
 * face itself so that hair and ears are covered too. Throws where the browser cannot look.
 */
export async function facesIn(source: ImageBitmapSource, scale: number, canvas: { width: number; height: number }): Promise<Box[]> {
  const Detector = (window as unknown as { FaceDetector: FaceDetectorLike }).FaceDetector;
  const faces = await new Detector().detect(source);
  return faces.map(({ boundingBox }) => {
    const pad = 0.2 * Math.max(boundingBox.width, boundingBox.height) * scale;
    const x = Math.max(0, boundingBox.x * scale - pad);
    const y = Math.max(0, boundingBox.y * scale - pad);
    return { x, y, width: Math.min(canvas.width - x, boundingBox.width * scale + 2 * pad), height: Math.min(canvas.height - y, boundingBox.height * scale + 2 * pad) };
  });
}

const boxFrom = (a: Point, b: Point): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });

function pointOf(event: React.PointerEvent<HTMLCanvasElement>): Point {
  const element = event.currentTarget;
  const shown = element.getBoundingClientRect();
  return {
    x: Math.min(element.width, Math.max(0, ((event.clientX - shown.left) / shown.width) * element.width)),
    y: Math.min(element.height, Math.max(0, ((event.clientY - shown.top) / shown.height) * element.height)),
  };
}

/** Drawing boxes on a canvas by dragging: the pointer handlers to put on it, and the box being drawn. */
export function useBoxDrawing(onBox: (box: Box) => void) {
  const start = useRef<Point | null>(null);
  const [drawing, setDrawing] = useState<Box | null>(null);
  const handlers = {
    onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
      event.currentTarget.setPointerCapture(event.pointerId);
      start.current = pointOf(event);
    },
    onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
      if (start.current) setDrawing(boxFrom(start.current, pointOf(event)));
    },
    onPointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
      if (!start.current) return;
      const box = boxFrom(start.current, pointOf(event));
      start.current = null;
      setDrawing(null);
      if (box.width >= MIN_BOX && box.height >= MIN_BOX) onBox(box);
    },
    onPointerCancel() {
      start.current = null;
      setDrawing(null);
    },
  };
  return { drawing, handlers };
}
