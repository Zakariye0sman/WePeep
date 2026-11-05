// The row of stories along the top of the Inbox (the owner, 22 October 2026: "right underneath that there's a users
// stories: at the very left there's your profile and a thought cloud with text like what's on your mind? ... that
// changes daily. And at the middle bottom of your profile there's a + button icon where you can create a story (if you
// click on your profile you can create a story either way)"). The cloud's line is a new one each day
// (lib/stories/rules.ts), and tapped it starts a story of words; the picture and the "+" open the camera for a story.
// Then the people one follows who have stories up (lib/stories/index.ts), something new to them first, ringed in green.
import Link from "next/link";

import { Avatar } from "@/components/people/avatar";
import { StoryRing } from "@/components/stories/story-ring";
import type { StoryPerson } from "@/lib/stories";
import { promptFor } from "@/lib/stories/rules";

type Me = { username: string | null; displayName: string | null; avatarId: string | null };

export function StoriesRow({ me, mine, people, now }: { me: Me; mine: number; people: StoryPerson[]; now: Date }) {
  return (
    <nav aria-label="Stories" className="-mx-4 overflow-x-auto px-4 pb-2 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul className="flex items-end gap-3">
        <li className="flex shrink-0 flex-col items-start">
          {/* the thought cloud over one's own picture: a line for the day, and a story of words when it is tapped */}
          <Link href="/stories/new" className="thought-cloud mb-3 ml-1 max-w-[10rem] px-3 py-1.5 text-xs font-medium leading-snug text-ink-soft hover:text-ink">
            {promptFor(now)}
          </Link>
          <div className="flex w-[4.75rem] flex-col items-center">
            <Link href="/capture?story=1" className="relative" aria-label="Add to your story" title="Add to your story">
              <StoryRing state={mine ? "seen" : null}>
                <Avatar person={me} size={64} />
              </StoryRing>
              <span className="absolute -bottom-1 left-1/2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full border-2 border-paper bg-brand text-on-brand" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              </span>
            </Link>
            {mine ? (
              <Link href="/stories/me" className="mt-2 text-xs font-semibold hover:underline">Your story</Link>
            ) : (
              <span className="mt-2 text-xs text-ink-soft">Your story</span>
            )}
          </div>
        </li>
        {people.map((person) => {
          const name = person.displayName || `@${person.username}`;
          return (
            <li key={person.id} className="flex w-[4.75rem] shrink-0 flex-col items-center">
              <Link href={`/stories/${person.username}`} aria-label={`${name}'s story${person.unseen ? ", new" : ""}${person.closeFriends ? ", for close friends" : ""}`} className="relative">
                <StoryRing state={person.unseen ? "new" : "seen"}>
                  <Avatar person={person} size={64} />
                </StoryRing>
                {/* (something new of theirs is for their close friends: lib/social/close-friends.ts) */}
                {person.closeFriends ? <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-paper bg-[#08753a] text-xs text-white" aria-hidden="true">★</span> : null}
              </Link>
              <span className={`mt-2 w-full truncate text-center text-xs ${person.unseen ? "font-semibold" : "text-ink-soft"}`}>{name}</span>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
