"use client";

// A story of words alone (lib/stories.ts): what they say, on one of a few colours, seen as it will be while it is
// written. The line in the Inbox's thought cloud is the field's prompt (lib/story-rules.ts).
import { useState } from "react";

import { addWordsStoryAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { STORY_BACKGROUNDS, STORY_TEXT_MAX } from "@/lib/story-rules";

export function StoryWords({ prompt }: { prompt: string }) {
  const [words, setWords] = useState("");
  const [colour, setColour] = useState<string>(STORY_BACKGROUNDS[0]);
  return (
    <ActionForm action={addWordsStoryAction} submitLabel="Add to your story" resetOnSuccess={false} className="space-y-4">
      <div className="mx-auto flex aspect-[9/16] w-full max-w-[16rem] items-center justify-center rounded-2xl p-6 text-center shadow-sm" style={{ background: colour }} aria-hidden="true">
        <p className="whitespace-pre-wrap break-words font-serif text-2xl font-semibold leading-snug text-white">{words || prompt}</p>
      </div>
      <div>
        <label htmlFor="story-text" className="label">What it says</label>
        <textarea id="story-text" name="text" rows={3} required maxLength={STORY_TEXT_MAX} placeholder={prompt} value={words} onChange={(event) => setWords(event.target.value)} className="field font-serif text-lg" />
      </div>
      <fieldset>
        <legend className="label">On</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {STORY_BACKGROUNDS.map((one) => (
            <label key={one} className="cursor-pointer">
              <input type="radio" name="background" value={one} checked={colour === one} onChange={() => setColour(one)} className="peer sr-only" />
              <span className="block h-10 w-10 rounded-full border-2 border-transparent ring-offset-2 ring-offset-paper peer-checked:ring-2 peer-checked:ring-brand peer-focus-visible:outline peer-focus-visible:outline-2" style={{ background: one }} aria-label={`Colour ${STORY_BACKGROUNDS.indexOf(one) + 1}`} />
            </label>
          ))}
        </div>
      </fieldset>
    </ActionForm>
  );
}
