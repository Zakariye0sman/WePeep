// Telling the pages a person has open, at once, that something has changed for them: a message has come, a message
// of theirs has been read, a request has arrived, there is something new among their notifications. The page then asks
// for itself again (components/shell/live-updates.tsx), so what is on the screen is always what the server says, never a copy the
// browser made up.
//
// It is this server's own memory and nothing more: who has a page open (a connection to app/api/live), and a way to
// say something to each. Nothing is stored. With one server, as now, that is the whole of it; with several, each
// would tell only the people connected to itself, and this would need a shared channel between them.
//
// It also answers "is this person here now?", for the people they are talking with (and only if they allow it).

/** What changed. "typing": someone in a conversation is writing (`userId`: who); the page shows it and asks for nothing. */
export type LiveEvent = { what: "message" | "read" | "request" | "notification" | "typing"; conversationId?: string; userId?: string };
type Listener = (event: LiveEvent) => void;

/** One person may have this many pages listening at once (a phone, a computer, a few tabs): more are turned away. */
export const LISTENERS_MAX = 8;

const holder = globalThis as unknown as { prosophicLive?: Map<string, Set<Listener>> };
const listeners = (holder.prosophicLive ??= new Map());

/** Starts listening for one person. Gives back what stops it; null when they have too many pages open already. */
export function listen(userId: string, listener: Listener): (() => void) | null {
  const mine = listeners.get(userId) ?? new Set<Listener>();
  if (mine.size >= LISTENERS_MAX) return null;
  mine.add(listener);
  listeners.set(userId, mine);
  return () => {
    mine.delete(listener);
    if (mine.size === 0) listeners.delete(userId);
  };
}

/** Says something to every page these people have open. (Someone with none open hears nothing: they see it when they come.) */
export function tell(userIds: string | readonly string[], event: LiveEvent): void {
  for (const userId of typeof userIds === "string" ? [userIds] : userIds) {
    for (const listener of listeners.get(userId) ?? []) {
      try {
        listener(event);
      } catch {
        /* a page that has gone: its connection is being closed */
      }
    }
  }
}

/** Whether this person has Prosophic open just now. */
export function isHere(userId: string): boolean {
  return (listeners.get(userId)?.size ?? 0) > 0;
}

/** For tests: nobody is listening. */
export function resetLive(): void {
  listeners.clear();
}
