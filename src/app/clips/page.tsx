// The clips: short videos of what is happening where people live, one to a screen (lib/clips/index.ts), in feeds side by
// side (lib/clips/genres.ts; components/clips/clip-feed.tsx). Opened by tapping a short video on Home: `start` is that clip, and
// the clips begin with it, in For you. `section`: a feed to open on. Anyone may watch; recording one is done in the
// app (/capture).
import type { Metadata } from "next";

import { ClipFeed } from "@/components/clips/clip-feed";
import { clipById, clipFeed } from "@/lib/clips";
import { FOR_YOU, sectionsFor } from "@/lib/clips/genres";
import { genresOf } from "@/lib/accounts/interests";
import { getViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "Clips", description: "Short videos of events and issues where people live, newest first." };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function ClipsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const viewer = await getViewer();
  const sections = sectionsFor(viewer ? await genresOf(viewer.id) : []);
  const startId = one(query.start);
  const start = startId && startId.length <= 64 ? await clipById(startId, viewer?.id ?? null) : null;
  // (a clip tapped on Home opens For you, with it first; otherwise the feed asked for, or For you)
  const at = start ? 0 : Math.max(0, sections.findIndex((section) => section.id === (one(query.section) || FOR_YOU)));
  const first = await clipFeed({ viewerId: viewer?.id ?? null, section: sections[at].id });
  const initial = start ? { ...first, clips: [start, ...first.clips.filter((clip) => clip.id !== start.id)] } : first;

  return (
    <>
      <h1 className="sr-only">Clips</h1>
      <ClipFeed sections={sections} at={at} initial={initial} signedIn={viewer !== null} />
    </>
  );
}
