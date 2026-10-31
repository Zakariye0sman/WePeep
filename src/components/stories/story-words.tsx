"use client";

// A story of words alone (lib/stories/index.ts): what they say, on one of a few colours, seen as it will be while it is
// written. The line in the Inbox's thought cloud is the field's prompt (lib/stories/rules.ts). It can be for close
// friends alone, and carry a poll or a question (lib/stories/stickers.ts).
import { useState } from "react";

import { addWordsStoryAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { STORY_BACKGROUNDS, STORY_TEXT_MAX } from "@/lib/stories/rules";
import { POLL_OPTION_MAX, POLL_QUESTION_MAX, QUESTION_MAX } from "@/lib/stories/stickers";

export function StoryWords({ prompt }: { prompt: string }) {
  const [words, setWords] = useState("");
  const [colour, setColour] = useState<string>(STORY_BACKGROUNDS[0]);
  const [sticker, setSticker] = useState<"none" | "poll" | "question">("none");
  return (
    <ActionForm action={addWordsStoryAction} submitLabel="Add to your story" resetOnSuccess={false} className="space-y-4">
      <div className="mx-auto flex aspect-[9/16] w-full max-w-[16rem] items-center justify-center rounded-2xl p-6 text-center shadow-sm" style={{ background: colour }} aria-hidden="true">
        <p className="whitespace-pre-wrap break-words font-display text-2xl font-semibold leading-snug text-white">{words || prompt}</p>
      </div>
      <div>
        <label htmlFor="story-text" className="label">What it says</label>
        <textarea id="story-text" name="text" rows={3} required maxLength={STORY_TEXT_MAX} value={words} onChange={(event) => setWords(event.target.value)} className="field font-display text-lg" />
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
      <fieldset>
        <legend className="label">On it</legend>
        <div className="mt-1 flex flex-wrap gap-2" role="radiogroup">
          {([["none", "Nothing more"], ["poll", "A poll"], ["question", "A question"]] as const).map(([value, label]) => (
            <label key={value} className="cursor-pointer">
              <input type="radio" name="sticker" value={value} checked={sticker === value} onChange={() => setSticker(value)} className="peer sr-only" />
              <span className="block rounded-full border border-rule px-3 py-1.5 text-sm peer-checked:border-brand peer-checked:bg-brand peer-checked:text-on-brand peer-focus-visible:outline peer-focus-visible:outline-2">{label}</span>
            </label>
          ))}
        </div>
        {sticker === "poll" ? (
          <div className="mt-3 space-y-2" data-sticker="poll">
            <input name="pollQuestion" required maxLength={POLL_QUESTION_MAX} placeholder="The question" aria-label="The poll's question" className="field" />
            <div className="grid grid-cols-2 gap-2">
              <input name="pollOne" required maxLength={POLL_OPTION_MAX} placeholder="Yes" aria-label="The first answer" className="field" />
              <input name="pollTwo" required maxLength={POLL_OPTION_MAX} placeholder="No" aria-label="The second answer" className="field" />
            </div>
            <p className="hint">Who chose what is never shown: people see how it stands once they have chosen.</p>
          </div>
        ) : sticker === "question" ? (
          <div className="mt-3 space-y-1" data-sticker="question">
            <input name="question" required maxLength={QUESTION_MAX} placeholder="Ask the people who see it" aria-label="The question" className="field" />
            <p className="hint">Their answers come to you as private messages.</p>
          </div>
        ) : null}
      </fieldset>
      <label className="flex items-start gap-3">
        <input type="checkbox" name="closeFriends" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
        <span>Close friends only <span className="block text-sm text-ink-soft">Only the people on your close friends list see it (Settings, Privacy).</span></span>
      </label>
    </ActionForm>
  );
}
