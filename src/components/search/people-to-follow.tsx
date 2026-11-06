// People the reader might follow (lib/search/discovery.ts, `peopleToFollow`): on Explore (the search page, before anything is
// searched) and on Home's Following tab while it is empty. Each with their picture, name, a line about them, and
// Follow. The app's: the website, for looking around, does not show it (data-acts).
import Link from "next/link";

import { Avatar } from "@/components/people/avatar";
import { FollowButton } from "@/components/people/follow-button";
import type { Suggestion } from "@/lib/search/discovery";
import { serverT } from "@/lib/site/i18n-server";

export async function PeopleToFollow({ people, returnTo, heading }: { people: Suggestion[]; returnTo: string; heading?: string }) {
  if (people.length === 0) return null;
  const t = await serverT();
  return (
    <section aria-labelledby="people-to-follow" className="mt-8" data-acts>
      <h2 id="people-to-follow" className="section-title">{heading ?? t("People to follow")}</h2>
      <ul className="divide-y divide-rule">
        {people.map((person) => (
          <li key={person.id} className="flex items-center gap-3 py-3">
            <Link href={`/u/${person.username}`} className="flex min-w-0 flex-1 items-center gap-3 hover:underline">
              <Avatar person={person} size={40} />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{person.displayName || `@${person.username}`}</span>
                <span className="block truncate text-sm text-ink-soft">
                  @{person.username}
                  {person.near ? ` · ${t("reports near you")}` : ""}
                </span>
                {person.bio ? <span className="block truncate text-sm text-ink-soft">{person.bio}</span> : null}
              </span>
            </Link>
            <FollowButton kind="user" id={person.id} following={false} returnTo={returnTo} what={`@${person.username}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}
