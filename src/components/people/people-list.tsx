// A list of people (who follows someone, whom they follow): each one's picture and name, leading to their profile.
import Link from "next/link";

import { Avatar } from "@/components/people/avatar";
import { EmptyState } from "@/components/shell/empty-state";
import type { Listed } from "@/lib/accounts/profile";

export function PeopleList({ people, empty }: { people: Listed[]; empty: string }) {
  if (people.length === 0) return <EmptyState icon="people" peeper="curious">{empty}</EmptyState>;
  return (
    <ul className="card divide-y divide-rule overflow-hidden">
      {people.map((person) => (
        <li key={person.id}>
          <Link href={`/u/${person.username}`} className="flex items-center gap-3 p-3 hover:bg-surface">
            <Avatar person={person} size={40} />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{person.displayName || `@${person.username}`}</span>
              {person.displayName ? <span className="block truncate text-sm text-ink-soft">@{person.username}</span> : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
