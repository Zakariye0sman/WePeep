// Communities (lib/social/communities.ts): those of the reader's own place first, then the most joined; the ones they
// are in; and starting one.
import type { Metadata } from "next";
import Link from "next/link";

import { startCommunityAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { getViewer } from "@/lib/accounts/session";
import { knownPlaceNames } from "@/lib/places/home";
import { COMMUNITY_ABOUT_MAX, COMMUNITY_NAME_MAX, communitiesOf, communitiesToFind } from "@/lib/social/communities";
import { plural } from "@/lib/site/format";
import { EmptyState } from "@/components/shell/empty-state";

export const metadata: Metadata = { title: "Communities" };
export const dynamic = "force-dynamic";

export default async function CommunitiesPage() {
  const viewer = await getViewer();
  const me = viewer ? await db.user.findUnique({ where: { id: viewer.id }, select: { homeLocationId: true } }) : null;
  const [found, mine, places] = await Promise.all([communitiesToFind(me?.homeLocationId ?? null), viewer ? communitiesOf(viewer.id) : [], viewer ? knownPlaceNames() : []]);
  const inThem = new Set(mine.map(({ community }) => community.id));

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="headline text-3xl">Communities</h1>
      <p className="mt-2 text-ink-soft">Groups for a place or a topic, like a neighbourhood news group. Anyone can read them; their members post in them.</p>

      {mine.length ? (
        <section className="mt-6" aria-labelledby="yours">
          <h2 id="yours" className="kicker">Yours</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {mine.map(({ community }) => <li key={community.id}><Link href={`/c/${community.slug}`} className="button button-small">{community.name}</Link></li>)}
          </ul>
        </section>
      ) : null}

      <section className="mt-6" aria-labelledby="find">
        <h2 id="find" className="kicker">{me?.homeLocationId ? "Near you, then the most joined" : "The most joined"}</h2>
        {found.length ? (
          <ul className="mt-2 space-y-3" data-communities>
            {found.filter((one) => !inThem.has(one.id)).map((one) => (
              <li key={one.id} className="card p-4">
                <h3 className="font-semibold"><Link href={`/c/${one.slug}`} className="hover:underline">{one.name}</Link></h3>
                <p className="text-sm text-ink-soft">{plural(one.members, "member")}{one.place ? ` · ${one.place}` : ""}</p>
                {one.about ? <p className="mt-1">{one.about}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="people" peeper="curious">No communities yet. Start the first.</EmptyState>
        )}
      </section>

      {viewer ? (
        <details className="card mt-6 p-4" data-acts>
          <summary className="cursor-pointer font-semibold">Start a community</summary>
          <ActionForm action={startCommunityAction} submitLabel="Start it" className="mt-3 space-y-3">
            <div>
              <label htmlFor="community-name" className="label">Its name</label>
              <input id="community-name" name="name" required minLength={3} maxLength={COMMUNITY_NAME_MAX} className="field" />
            </div>
            <div>
              <label htmlFor="community-about" className="label">What it is for (optional)</label>
              <textarea id="community-about" name="about" rows={2} maxLength={COMMUNITY_ABOUT_MAX} className="field" />
            </div>
            <div>
              <label htmlFor="community-place" className="label">Its place, if it is local (optional)</label>
              <input id="community-place" name="place" list="community-places" maxLength={80} autoComplete="off" className="field" />
              <datalist id="community-places">{places.map((name) => <option key={name} value={name} />)}</datalist>
            </div>
            <p className="hint">You look after it: you can take a post out of it, or a member out. The rules of WePeep apply here as everywhere.</p>
          </ActionForm>
        </details>
      ) : null}
    </div>
  );
}
