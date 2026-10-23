// A new story of words alone, on a colour (components/stories/story-words.tsx): from the thought cloud over one's own picture
// in the Inbox, or "Words" in the camera. A picture or a video is taken with the camera (/capture?story=1).
import type { Metadata } from "next";
import Link from "next/link";

import { StoryWords } from "@/components/stories/story-words";
import { requireViewer } from "@/lib/accounts/session";
import { promptFor } from "@/lib/stories/rules";

export const metadata: Metadata = { title: "Your story" };
export const dynamic = "force-dynamic";

export default async function NewStoryPage() {
  await requireViewer("/stories/new");
  return (
    <div className="mx-auto max-w-md">
      <h1 className="headline text-3xl app:sr-only">Your story</h1>
      <div className="mt-2">
        <StoryWords prompt={promptFor(new Date())} />
      </div>
      <p className="mt-6 text-center">
        <Link href="/capture?story=1" className="link">A picture or a video instead</Link>
      </p>
      <p className="hint mt-2 text-center">Up for a day, for the people who follow you; then it is gone.</p>
    </div>
  );
}
