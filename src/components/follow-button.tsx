// Follow a person, a place or a topic. A plain form: it works without JavaScript.
import { followAction } from "@/app/actions";

export function FollowButton({ kind, id, following, returnTo, what }: { kind: "user" | "place" | "topic"; id: string; following: boolean; returnTo: string; what: string }) {
  return (
    <form action={followAction} data-acts>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <button type="submit" className={`button button-small ${following ? "" : "button-primary"}`} aria-pressed={following} aria-label={`${following ? "Stop following" : "Follow"} ${what}`}>
        {following ? "Following" : "Follow"}
      </button>
    </form>
  );
}
