// A copy to keep (the owner's spec, 29 October 2026: "Credit watermark on downloads and shares, linking back to the
// original verified post"). A picture or video saved from a post carries, burnt in along its foot, who reported it, its
// label when it was saved and the address of the post, so that it does not travel without them. Footage credited to
// someone who posted it first (lib/media/originals.ts) names them and links to their post, whoever's post it was saved from.
//
// "What you post stays yours" (the Terms), so handing it to other people is for the reporter to allow: they can always
// save their own, and others only if they said so in Settings (User.allowCopies, off unless chosen). An anonymous post is
// saved by its reporter alone, and always says "Anonymous source". A post labelled False is saved by nobody: a copy would
// go where its label does not. Whoever cannot see someone's posts for a block cannot save them either.
//
// The copy is made when asked for, kept nowhere, and carries no metadata. A video is at most two minutes and one is made
// at a time: this server is small, and re-encoding is the heaviest thing it does.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { ImageResponse } from "next/og";
import sharp from "sharp";

import { db } from "@/lib/db";
import { describeVideo, readVideoInfo, runFfmpeg, sniff } from "@/lib/media/process";
import { ANONYMOUS_NAME } from "@/lib/posts/anonymous";
import { labelWords } from "@/lib/posts/labels";
import { siteBase } from "@/lib/site/share";
import { getStorage } from "@/lib/storage";

export const COPY_MAX_SECONDS = 120;
/** A copy's longest side, for a picture; a video's short side. */
const PICTURE_SIDE = 1600;
const VIDEO_SIDE = 720;
const TIME_LIMIT_MS = 100_000;
const GONE = "That post is no longer up.";

export class CopyError extends Error {}

/** What a copy carries. Plain characters only: the strip's font is the one bundled with the site, for any server. */
export type Credit = { by: string; label: string; link: string };

/** Which file of a post is copied, with what credit: or why not. */
export async function whatToCopy(postId: string, viewerId: string) {
  const reporter = { id: true, removedAt: true, status: true, stance: true, anonymous: true, authorId: true, author: { select: { username: true, allowCopies: true } } } as const;
  const post = await db.post.findUnique({
    where: { id: postId },
    select: {
      ...reporter,
      parentId: true,
      media: {
        where: { status: "READY", kind: { in: ["IMAGE", "VIDEO"] } },
        orderBy: { createdAt: "asc" },
        take: 1,
        select: { kind: true, storageKey: true, durationSeconds: true, original: { select: { post: { select: reporter } } } },
      },
    },
  });
  if (!post || post.removedAt || post.parentId) throw new CopyError(GONE);
  const file = post.media[0];
  if (!file) throw new CopyError("This post has no picture or video to save.");
  // (footage someone else posted first is theirs: it credits them, and they decide)
  const first = file.original?.post && !file.original.post.removedAt ? file.original.post : null;
  const source = first ?? post;
  if (post.status === "FALSE" || source.status === "FALSE") throw new CopyError("A post labelled False cannot be saved.");
  if (viewerId !== source.authorId) {
    if (source.anonymous) throw new CopyError("Only its reporter can save a copy of an anonymous post.");
    if (!source.author.allowCopies) throw new CopyError("This reporter has not allowed copies of their footage.");
    const apart = await db.block.count({ where: { OR: [{ blockerId: viewerId, blockedId: source.authorId }, { blockerId: source.authorId, blockedId: viewerId }] } });
    if (apart) throw new CopyError(GONE);
  }
  if (file.kind === "VIDEO" && (file.durationSeconds ?? 0) > COPY_MAX_SECONDS) throw new CopyError("This video is too long to save a copy of. Share its link instead.");
  const credit: Credit = {
    by: source.anonymous ? ANONYMOUS_NAME : source.author.username ? `@${source.author.username}` : "a reporter",
    label: labelWords(source.status, source.stance),
    link: `${siteBase().host}/post/${source.id}`,
  };
  return { file, credit, postId: source.id };
}

/** The strip along a copy's foot: as wide as the copy, a little of its height, and see-through enough to show what is under it. */
async function stripFor(width: number, height: number, credit: Credit): Promise<Buffer> {
  const high = Math.min(Math.max(44, Math.round(Math.sqrt(width * height) * 0.09)), Math.max(1, Math.floor(height / 2)));
  const big = Math.max(8, Math.min(Math.round(high * 0.3), Math.floor(width / 30)));
  const made = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: `0 ${Math.round(big * 0.8)}px`, background: "rgba(0,0,0,0.62)", color: "#ffffff" }}>
        <div style={{ display: "flex", fontSize: big }}>{`Prosophic · ${credit.by} · ${credit.label}`}</div>
        <div style={{ display: "flex", fontSize: Math.round(big * 0.82) }}>{credit.link}</div>
      </div>
    ),
    { width, height: high },
  );
  return Buffer.from(await made.arrayBuffer());
}

/** A stored picture with the strip burnt in, as a JPEG with no metadata. */
export async function creditedPicture(file: Buffer, credit: Credit): Promise<Buffer> {
  const { data, info } = await sharp(file, { failOn: "none", limitInputPixels: 100_000_000 })
    .rotate()
    .resize({ width: PICTURE_SIDE, height: PICTURE_SIDE, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .png()
    .toBuffer({ resolveWithObject: true });
  return sharp(data).composite([{ input: await stripFor(info.width, info.height, credit), gravity: "south" }]).jpeg({ quality: 88 }).toBuffer();
}

let making = false;

/** A stored video with the strip burnt in, as an MP4 with no metadata. One at a time. */
export async function creditedVideo(file: Buffer, credit: Credit): Promise<Buffer> {
  const sniffed = sniff(file);
  if (sniffed?.kind !== "VIDEO") throw new CopyError("That video could not be read.");
  if (making) throw new CopyError("Another copy is being made. Please try again in a minute.");
  making = true;
  const work = await mkdtemp(path.join(tmpdir(), "prosophic-copy-"));
  const source = path.join(work, `in.${sniffed.extension}`);
  const strip = path.join(work, "strip.png");
  const target = path.join(work, "out.mp4");
  try {
    await writeFile(source, file);
    const { width, height } = readVideoInfo(await describeVideo(source));
    if (!width || !height) throw new CopyError("That video could not be read.");
    // (its short side at most VIDEO_SIDE, and both sides even, which the video format needs)
    const scale = Math.min(1, VIDEO_SIDE / Math.min(width, height));
    const wide = Math.round((width * scale) / 2) * 2;
    const high = Math.round((height * scale) / 2) * 2;
    await writeFile(strip, await stripFor(wide, high, credit));
    const result = await runFfmpeg(
      [
        "-hide_banner", "-nostdin", "-y", "-i", source, "-i", strip,
        "-filter_complex", `[0:v]scale=${wide}:${high}[base];[base][1:v]overlay=0:main_h-overlay_h[out]`,
        "-map", "[out]", "-map", "0:a?", "-map_metadata", "-1",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", target,
      ],
      { timeoutMs: TIME_LIMIT_MS },
    );
    if (result.code !== 0) throw new CopyError("The copy could not be made. Please try again later.");
    return await readFile(target);
  } finally {
    making = false;
    await rm(work, { recursive: true, force: true });
  }
}

/** The copy of a post someone asked to save. */
export async function copyOfPost(postId: string, viewerId: string): Promise<{ data: Buffer; mimeType: string; name: string }> {
  const { file, credit, postId: sourceId } = await whatToCopy(postId, viewerId);
  const stored = await getStorage().get(file.storageKey);
  if (!stored) throw new CopyError(GONE);
  return file.kind === "IMAGE"
    ? { data: await creditedPicture(stored, credit), mimeType: "image/jpeg", name: `prosophic-${sourceId}.jpg` }
    : { data: await creditedVideo(stored, credit), mimeType: "video/mp4", name: `prosophic-${sourceId}.mp4` };
}
