"use client";

// Blurring faces in a photo before it leaves the device. The reporter draws a box over each face (or lets the browser
// find them, where it can); those parts of the picture are replaced by coarse blocks, here, in the browser. The
// original never reaches the site: only the blurred picture is uploaded.
import { useT } from "@/components/shell/language";
import { useEffect, useRef, useState } from "react";

import { canFindFaces, facesIn, outline, pixelate, useBoxDrawing, type Box } from "@/components/composer/blur-tools";

const LONGEST_SIDE = 2400;

export function FaceBlur({ file, onDone, onCancel }: { file: File; onDone: (blurred: Blob) => void; onCancel: () => void }) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const original = useRef<ImageBitmap | null>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const { drawing, handlers } = useBoxDrawing((box) => setBoxes((current) => [...current, box]));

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
    if (drawing) outline(context, drawing);
  }, [boxes, drawing]);

  async function findFaces() {
    const element = canvas.current;
    if (!element || !original.current) return;
    setFinding(true);
    setProblem(null);
    try {
      const faces = await facesIn(original.current, element.width / original.current.width, element);
      if (faces.length === 0) setProblem(t("No faces were found automatically. Draw a box over each face yourself."));
      setBoxes((current) => [...current, ...faces]);
    } catch {
      setProblem(t("Faces could not be found automatically here. Draw a box over each face yourself."));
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
    element.toBlob((blob) => (blob ? onDone(blob) : setProblem(t("The blurred picture could not be made. Please try again."))), "image/jpeg", 0.9);
  }

  return (
    <div className="rounded-2xl bg-surface p-3">
      <p className="font-semibold">{t("Blur faces")}</p>
      <p className="hint">{t("Drag a box over each face. Only the blurred picture is uploaded; the original stays on your device.")}</p>
      <canvas
        ref={canvas}
        className="mt-2 h-auto max-h-[60vh] w-full touch-none rounded border border-rule object-contain"
        aria-label={t("The photo. Drag over a face to blur it.")}
        {...handlers}
      />
      {problem ? <p role="alert" className="error mt-2">{problem}</p> : null}
      <p className="mt-2 text-sm" role="status">{boxes.length === 0 ? t("Nothing blurred yet.") : boxes.length === 1 ? t("1 area blurred.") : t("{count} areas blurred.", { count: boxes.length })}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {canFindFaces() ? (
          <button type="button" className="button button-small" onClick={findFaces} disabled={finding}>
            {finding ? t("Looking…") : t("Find faces for me")}
          </button>
        ) : null}
        <button type="button" className="button button-small" onClick={() => setBoxes((current) => current.slice(0, -1))} disabled={boxes.length === 0}>{t("Undo last")}</button>
        <button type="button" className="button button-small button-primary" onClick={finish} disabled={boxes.length === 0}>{t("Use the blurred photo")}</button>
        <button type="button" className="button button-small button-quiet" onClick={onCancel}>{t("Cancel")}</button>
      </div>
    </div>
  );
}
