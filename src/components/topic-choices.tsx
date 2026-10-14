// The news topics to choose from, each with its emoji, as a row of pills to tap (setting up, and Settings). Plain
// checkboxes underneath, so a form sends what is ticked as `topic`, and a keyboard or a screen reader works them as
// any other.
import { CHOOSABLE_TOPICS } from "@/lib/news/topics";

export function TopicChoices({ chosen, legend }: { chosen: readonly string[]; legend: string }) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <ul className="mt-2 flex flex-wrap gap-2">
        {CHOOSABLE_TOPICS.map((topic) => (
          <li key={topic.id}>
            <label className="flex cursor-pointer select-none items-center gap-2 rounded-full border border-rule bg-raised px-4 py-2 font-medium has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-on-brand has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)]">
              <input type="checkbox" name="topic" value={topic.id} defaultChecked={chosen.includes(topic.id)} className="sr-only" />
              <span aria-hidden="true">{topic.emoji}</span>
              {topic.label}
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
