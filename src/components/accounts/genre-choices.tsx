// The genres of short video to choose from, each with its emoji, as a row of pills to tap (setting up, and Settings;
// lib/clips/genres.ts). Plain checkboxes underneath, so a form sends what is ticked as `genre`, and a keyboard or a screen
// reader works them as any other.
import { GENRES } from "@/lib/clips/genres";

export function GenreChoices({ chosen, legend }: { chosen: readonly string[]; legend: string }) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <ul className="mt-2 flex flex-wrap gap-2">
        {GENRES.map((genre) => (
          <li key={genre.id}>
            <label className="flex cursor-pointer select-none items-center gap-2 rounded-full border border-rule bg-raised px-4 py-2 font-medium has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-on-brand has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)]">
              <input type="checkbox" name="genre" value={genre.id} defaultChecked={chosen.includes(genre.id)} className="sr-only" />
              <span aria-hidden="true">{genre.emoji}</span>
              {genre.label}
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
