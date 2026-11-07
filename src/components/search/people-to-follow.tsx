// People the reader might follow (lib/search/discovery.ts, `peopleToFollow`): on Explore (the search page, before anything is
// searched), in its one section of people (`bare`: the list alone), and on Home's Following tab while it is empty. Each
// with their picture, name, a line about them, and Follow. The app's: the website, for looking around, does not show it
// (data-acts).
import Link from "next/link";

import { Avatar } from "@/components/people/avatar";
import { FollowButton } from "@/components/people/follow-button";
import type { Suggestion } from "@/lib/search/discovery";
import { serverT } from "@/lib/site/i18n-server";

function Suggested({ person, returnTo, near }: { person: Suggestion; returnTo: string; near: string }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <Link href={`/u/${person.username}`} className="flex min-w-0 flex-1 items-center gap-3 hover:underline">
        <Avatar person={person} size={40} />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{person.displayName || `@${person.username}`}</span>
          <span className="block truncate text-sm text-ink-soft">
            @{person.username}
            {person.near ? ` · ${near}` : ""}
          </span>
          {person.bio ? <span className="block truncate text-sm text-ink-soft">{person.bio}</span> : null}
        </span>
      </Link>
      <FollowButton kind="user" id={person.id} following={false} returnTo={returnTo} what={`@${person.username}`} />
    </li>
  );
}

/** `bare`: the list alone, inside a section of the page's own (Search's "People"). */
export async function PeopleToFollow({ people, returnTo, heading, bare = false }: { people: Suggestion[]; returnTo: string; heading?: string; bare?: boolean }) {
  if (people.length === 0) return null;
  const t = await serverT();
  const list = (
    <ul className="divide-y divide-rule" data-acts={bare || undefined}>
      {people.map((person) => (
        <Suggested key={person.id} person={person} returnTo={returnTo} near={t("reports near you")} />
      ))}
    </ul>
  );
  if (bare) return list;
  return (
    <section aria-labelledby="people-to-follow" className="mt-8" data-acts>
      <h2 id="people-to-follow" className="section-title">{heading ?? t("People to follow")}</h2>
      {list}
    </section>
  );
}
