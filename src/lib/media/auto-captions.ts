// Captions made for a video's speech by the AI (the owner, 7 November 2026, as TikTok and Instagram make them): Groq's
// speech-to-text (Whisper), which already runs the app's AI, on a video posted publicly, in the background after it is
// posted. Only its sound goes, as a small sound file made here (ffmpeg), and nothing about who posted it; never a
// message's video. Kept beside the video (MediaAsset.autoWords) and shown as its caption track when its reporter wrote
// none, said to be automatic (app/media/[id]/words). Without GROQ_API_KEY none are made.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { runFfmpeg } from "@/lib/media/process";
import { readWords, WORDS_MAX, type VideoWord } from "@/lib/media/video-words";
import { getStorage } from "@/lib/storage";

/** The background job that makes them (lib/jobs/handlers.ts). */
export const CAPTIONS_JOB = "media:captions";
const ENDPOINT = "https://api.groq.com/openai/v1/audio/transcriptions";
const MODEL = "whisper-large-v3-turbo";
/** A stretch the speech-to-text thinks more likely silence than speech is left out (it can make words up there). */
const NOT_SPEECH = 0.6;

export type Segment = { start: number; end: number; text: string; no_speech_prob?: number };

/** What the speech-to-text heard, as words on a video (lib/media/video-words.ts): each stretch at its time, at the foot. */
export function wordsFromSegments(segments: readonly Segment[]): VideoWord[] | null {
  const heard = segments
    .filter((one) => (one.no_speech_prob ?? 0) < NOT_SPEECH && one.text.trim())
    .slice(0, WORDS_MAX)
    .map((one) => ({ at: one.start, until: Math.max(one.end, one.start + 0.5), text: one.text, top: false }));
  return readWords(heard);
}

/** Queues captions for a post's videos, when there is a speech-to-text to make them. */
export async function queueCaptions(postId: string): Promise<boolean> {
  if (!process.env.GROQ_API_KEY) return false;
  const videos = await db.mediaAsset.count({ where: { postId, kind: "VIDEO" } });
  return videos ? enqueue(CAPTIONS_JOB, { postId }, { dedupeKey: `captions:${postId}` }).catch(() => false) : false;
}

/** Makes the captions for a post's videos that have none (run by the job). */
export async function makeCaptions(postId: string): Promise<number> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return 0;
  const post = await db.post.findUnique({ where: { id: postId }, select: { removedAt: true } });
  if (!post || post.removedAt) return 0;
  const videos = await db.mediaAsset.findMany({ where: { postId, kind: "VIDEO", status: "READY" }, select: { id: true, storageKey: true, words: true, autoWords: true } });
  let made = 0;
  for (const video of videos) {
    if (video.autoWords !== null) continue;
    const file = await getStorage().get(video.storageKey);
    if (!file) continue;
    const folder = await mkdtemp(path.join(tmpdir(), "wepeop-captions-"));
    try {
      const input = path.join(folder, "video");
      const sound = path.join(folder, "sound.mp3");
      await writeFile(input, file);
      // (its sound alone, small: one channel, enough for speech)
      const ran = await runFfmpeg(["-y", "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", sound], { timeoutMs: 120_000 });
      if (ran.code !== 0) continue;
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(await readFile(sound))], { type: "audio/mpeg" }), "sound.mp3");
      form.append("model", MODEL);
      form.append("response_format", "verbose_json");
      const answer = await fetch(ENDPOINT, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
      if (!answer.ok) throw new Error(`speech-to-text answered ${answer.status}`);
      const words = wordsFromSegments(((await answer.json()) as { segments?: Segment[] }).segments ?? []);
      // (nothing heard: kept as none, so that it is not asked again)
      await db.mediaAsset.update({ where: { id: video.id }, data: { autoWords: (words ?? []) as unknown as Prisma.InputJsonValue } });
      made += 1;
    } finally {
      await rm(folder, { recursive: true, force: true }).catch(() => undefined);
    }
  }
  return made;
}
