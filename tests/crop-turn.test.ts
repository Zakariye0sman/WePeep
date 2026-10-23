// Turning and cropping a picture before it is posted (lib/media/picture-edits.ts, components/media/picture-editor.tsx). What must
// hold: a spot turned and turned back is where it was, and four quarter turns are none; a crop turned four times is
// itself; a spot of the picture keeps its place through any change of frame, and a line its thickness on the picture; a
// crop of a shape is the largest in the middle; a crop is said on the post and in the credentials, and turning alone is
// not an edit the post tells of.
import { describe, expect, it } from "vitest";

const { cropOfShape, editsSentence, frameWidth, readEdits, reframePoint, turnCrop, turnPoint, unturnPoint, wholeCrop } = await import("@/lib/media/picture-edits");
const { NO_EDITS, editKinds, reframe, untouched } = await import("@/components/media/picture-editor");
const { publishedManifest } = await import("@/lib/media/provenance");

type Turn = 0 | 1 | 2 | 3;
const TURNS: Turn[] = [0, 1, 2, 3];
const near = (got: readonly number[], want: readonly number[]) => got.forEach((value, at) => expect(value).toBeCloseTo(want[at], 6));

describe("turning", () => {
  it("puts a spot back where it was when turned back, and four quarter turns are none", () => {
    for (const turn of TURNS) {
      for (const [x, y] of [[0.1, 0.2], [0.75, 0.3], [0, 1]]) near(unturnPoint(...turnPoint(x, y, turn), turn), [x, y]);
    }
    let spot: [number, number] = [0.2, 0.7];
    for (let quarter = 0; quarter < 4; quarter += 1) spot = turnPoint(...spot, 1);
    near(spot, [0.2, 0.7]);
    near(turnPoint(0.3, 0.4, 1), [0.6, 0.3]);   // (a quarter clockwise: the left edge goes to the top)
  });

  it("keeps a crop on the same part of the picture, and four turns of it are none", () => {
    expect(turnCrop({ x: 0.25, y: 0, width: 0.5, height: 1 })).toEqual({ x: 0, y: 0.25, width: 1, height: 0.5 });
    let crop = { x: 0.1, y: 0.2, width: 0.3, height: 0.5 };
    for (let quarter = 0; quarter < 4; quarter += 1) crop = turnCrop(crop);
    near([crop.x, crop.y, crop.width, crop.height], [0.1, 0.2, 0.3, 0.5]);
  });
});

describe("a frame", () => {
  const size = { width: 400, height: 200 };

  it("keeps each spot of the picture in its place, whatever the turn and the crop", () => {
    const whole = { turn: 0 as Turn, crop: null };
    const left = { turn: 0 as Turn, crop: { x: 0.2, y: 0.2, width: 0.5, height: 0.5 } };
    near(reframePoint(0.3, 0.4, whole, left), [0.2, 0.4]);
    near(reframePoint(0.2, 0.4, left, whole), [0.3, 0.4]);
    for (const turn of TURNS) {
      const turned = { turn, crop: { x: 0.1, y: 0.05, width: 0.7, height: 0.9 } };
      near(reframePoint(...reframePoint(0.45, 0.6, left, turned), turned, left), [0.45, 0.6]);
    }
  });

  it("is as wide as the part of the picture kept, turned", () => {
    expect(frameWidth({ turn: 0, crop: null }, size)).toBe(400);
    expect(frameWidth({ turn: 1, crop: null }, size)).toBe(200);
    expect(frameWidth({ turn: 0, crop: { x: 0, y: 0, width: 0.5, height: 1 } }, size)).toBe(200);
  });

  it("of a shape is the largest of it in the middle", () => {
    expect(cropOfShape(1, size, 0)).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 });
    expect(cropOfShape(1, size, 1)).toEqual({ x: 0, y: 0.25, width: 1, height: 0.5 });
    const wide = cropOfShape(16 / 9, size, 0);
    expect(wide.height).toBe(1);
    expect(wide.width).toBeCloseTo((200 * 16) / 9 / 400, 6);
    expect(wide.x).toBeCloseTo((1 - wide.width) / 2, 6);
    expect([wholeCrop(null), wholeCrop({ x: 0, y: 0, width: 1, height: 1 }), wholeCrop({ x: 0.1, y: 0, width: 0.9, height: 1 })]).toEqual([true, true, false]);
  });
});

describe("words and lines", () => {
  it("stay on their spots of the picture when it is cropped or turned, a line as thick on it", () => {
    const size = { width: 400, height: 200 };
    const edits = { ...NO_EDITS, words: [{ id: 1, text: "Here", x: 0.25, y: 0.5, colour: "#ffffff" }], strokes: [{ colour: "#ffffff", width: 0.01, points: [0.25, 0.5, 0.5, 0.5] }] };
    const halved = reframe(edits, { turn: 0, crop: { x: 0, y: 0, width: 0.5, height: 1 } }, size);
    expect([halved.words[0].x, halved.words[0].y]).toEqual([0.5, 0.5]);
    expect(halved.strokes[0].points).toEqual([0.5, 0.5, 1, 0.5]);
    expect(halved.strokes[0].width).toBeCloseTo(0.02, 6);   // (half as wide a frame: the same line on the picture)
    const turned = reframe(edits, { turn: 1, crop: null }, size);
    expect([turned.words[0].x, turned.words[0].y]).toEqual([0.5, 0.25]);
    expect(turned.strokes[0].width).toBeCloseTo(0.02, 6);   // (turned, the frame is 200 wide, not 400)
    const outside = reframe(edits, { turn: 0, crop: { x: 0.5, y: 0, width: 0.5, height: 1 } }, size);
    expect(outside.words[0].x).toBe(0);   // (kept at the edge)
  });
});

describe("what the post says", () => {
  it("tells of a crop, not of a turn alone", () => {
    expect(editKinds({ ...NO_EDITS, crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } })).toEqual(["crop"]);
    expect(editKinds({ ...NO_EDITS, turn: 1 })).toEqual([]);
    expect([untouched({ ...NO_EDITS, turn: 1 }), untouched(NO_EDITS)]).toEqual([false, true]);
    expect(editsSentence(["crop"])).toBe("Cropped");
    expect(editsSentence(["crop", "text"])).toBe("Cropped, and words added");
    expect(editsSentence(["crop", "text", "filter"])).toBe("Cropped, and words and a filter added");
    expect(readEdits("text,crop")).toEqual(["crop", "text"]);
    const actions = (publishedManifest({ rewritten: "re-encoded", facesBlurred: false, edits: ["crop"], original: null }).assertions as { data: { actions?: { action: string }[] } }[])[0].data.actions!.map((one) => one.action);
    expect(actions).toContain("c2pa.cropped");
  });
});
