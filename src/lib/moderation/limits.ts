// Brakes on flooding and on automated use: how much one person (or, before anyone is signed in, one connection) may
// do in a stretch of time. Every limit is far above what a person does by hand; what they stop is a program.
//
// Two kinds of count:
//   - What leaves a row behind (a post, a message, an upload, a flag) is counted from the database, where it is made
//     (lib/posts/create.ts, lib/messages/index.ts, lib/media/upload.ts, lib/moderation/index.ts). Those counts survive a restart.
//   - What leaves none, or can be undone and done again (a like taken back and given again, a follow, a sign-in link
//     asked for), is counted HERE, in the server's memory: a window of time for each person and each kind of thing.
//     Nothing of it is written anywhere, and it is forgotten when the server restarts.
//
// Before sign-in there is no person to count, so the connection's address is counted instead. It is never stored:
// it is turned into a meaningless key (with a secret made afresh each time the server starts) and only that key is
// held, in memory, for at most the length of the window. The Privacy Policy says so.
import { createHash, randomBytes } from "node:crypto";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type Rule = { max: number; perMs: number; say: string };

const soon = "Please try again a little later.";

export const RULES = {
  // (posting and replying, and sending messages, in a burst: a person answering in a busy thread may write one every
  // few seconds for a while; a program writes far more)
  postBurst: { max: 15, perMs: MINUTE, say: "You are posting very quickly. Please wait a moment and try again." },
  messageBurst: { max: 30, perMs: MINUTE, say: "You are sending messages very quickly. Please wait a moment and try again." },
  like: { max: 300, perMs: HOUR, say: `You have liked a lot of posts in the last hour. ${soon}` },
  repost: { max: 60, perMs: HOUR, say: `You have reposted a lot in the last hour. ${soon}` },
  // ("I saw this too": a person is a witness to a few things a day, not a hundred an hour)
  corroborate: { max: 30, perMs: HOUR, say: `You have said you saw a lot of things in the last hour. ${soon}` },
  // (a complaint about a post, from someone it concerns: a few at most, from one person or one connection)
  complaint: { max: 5, perMs: HOUR, say: `A lot of complaints have come from here in the last hour. ${soon}` },
  phone: { max: 3, perMs: HOUR, say: `A lot of codes have been asked for in the last hour. ${soon}` },
  // (what Search suggests while someone types: a few a second while they type, lib/search/suggest.ts)
  suggest: { max: 600, perMs: HOUR, say: "" },
  // (the Discover map, asked for each time it comes to rest: a reader moving it about asks a few hundred times an hour,
  // app/api/map/route.ts)
  mapView: { max: 1200, perMs: HOUR, say: "" },
  // (a label challenged by a reader: lib/posts/verification.ts)
  challenge: { max: 5, perMs: DAY, say: "You have challenged five labels today. Please try again tomorrow." },
  // (a tip to a newsroom, from one account or one connection: lib/accounts/tips.ts)
  tip: { max: 5, perMs: HOUR, say: `Several tips have been sent from here in the last hour. ${soon}` },
  helpful: { max: 200, perMs: HOUR, say: `You have marked a lot of evidence in the last hour. ${soon}` },
  follow: { max: 100, perMs: HOUR, say: `You have followed a lot of people and places in the last hour. ${soon}` },
  block: { max: 60, perMs: HOUR, say: `You have blocked or unblocked a lot of people in the last hour. ${soon}` },
  mute: { max: 100, perMs: HOUR, say: `You have muted or unmuted a lot in the last hour. ${soon}` },
  save: { max: 300, perMs: HOUR, say: `You have saved a lot of posts in the last hour. ${soon}` },
  vote: { max: 200, perMs: HOUR, say: `You have answered a lot of polls in the last hour. ${soon}` },
  react: { max: 300, perMs: HOUR, say: `You have reacted to a lot of messages in the last hour. ${soon}` },
  // (someone typing is said at most every few seconds by their page: a long conversation is a few hundred an hour)
  typing: { max: 1200, perMs: HOUR, say: "" },
  // (a clip counted as watched, once a page: a reader going through the clips quickly sees a few hundred an hour)
  view: { max: 600, perMs: HOUR, say: `You have opened or watched a great many posts in the last hour. ${soon}` },
  // (cards seen in a feed, told by the page in batches for their authors' Insights: lib/posts/insights.ts)
  seen: { max: 400, perMs: HOUR, say: `That is a great many posts seen in the last hour. ${soon}` },
  // (a post translated for someone, when no translation of it into their language is kept yet: the AI is asked)
  translate: { max: 100, perMs: HOUR, say: `You have had a lot of posts translated in the last hour. ${soon}` },
  // (a link's card shown for the first time, when the page it leads to is read by this server)
  preview: { max: 120, perMs: HOUR, say: `A great many links have been looked at from here in the last hour. ${soon}` },
  settings: { max: 60, perMs: HOUR, say: `You have changed your settings many times in the last hour. ${soon}` },
  exportData: { max: 3, perMs: DAY, say: "You have downloaded your data three times today. Please try again tomorrow." },
  evidenceFile: { max: 30, perMs: DAY, say: "You have made a lot of evidence files today. Please try again tomorrow." },
  saveCopy: { max: 20, perMs: DAY, say: "You have saved a lot of copies today. Please try again tomorrow." },
  findFriends: { max: 5, perMs: DAY, say: "You have looked for friends from your contacts several times today. Please try again tomorrow." },
  // (asking for a sign-in link: to one email address, and from one connection)
  signInLink: { max: 5, perMs: HOUR, say: "Several sign-in links have been sent to that address in the last hour. Use the newest one, or try again later." },
  signInFrom: { max: 20, perMs: HOUR, say: `A lot of sign-in links have been asked for from your connection in the last hour. ${soon}` },
  // (signing in with a passkey, from one connection)
  passkeySignIn: { max: 30, perMs: HOUR, say: `A lot of sign-ins have been tried from your connection in the last hour. ${soon}` },
} as const satisfies Record<string, Rule>;

export type RuleName = keyof typeof RULES;

/** An account made less than this long ago is new: it may do a third as much, as a brake on accounts made to flood. */
export const NEW_ACCOUNT_HOURS = 24;
export const NEW_ACCOUNT_SHARE = 1 / 3;

export const isNewAccount = (createdAt: Date, now = Date.now()): boolean => now - createdAt.getTime() < NEW_ACCOUNT_HOURS * HOUR;

/** What a limit is for an account of this age: the full limit, or a third of it (never less than one) while it is new. */
export function limitFor(max: number, createdAt: Date | null | undefined, now = Date.now()): number {
  return createdAt && isNewAccount(createdAt, now) ? Math.max(1, Math.floor(max * NEW_ACCOUNT_SHARE)) : max;
}

/** A sentence the person can act on. */
export class LimitError extends Error {}

type Counts = { windows: Map<string, number[]>; secret: Buffer; sweptAt: number };
const holder = globalThis as unknown as { wepeopLimits?: Counts };
const state: Counts = (holder.wepeopLimits ??= { windows: new Map<string, number[]>(), secret: randomBytes(32), sweptAt: 0 });
const LONGEST = Math.max(...Object.values(RULES).map((rule) => rule.perMs));

/** Now and then, windows nobody has added to for longer than the longest limit are dropped, so the memory stays small. */
function sweep(now: number): void {
  if (now - state.sweptAt < 10 * MINUTE) return;
  state.sweptAt = now;
  for (const [key, times] of state.windows) {
    if (times.length === 0 || now - times[times.length - 1] > LONGEST) state.windows.delete(key);
  }
}

/**
 * Counts one more of `rule` for `who`, if they are still under the limit. False: they are at it, and nothing was
 * counted. `createdAt`: the account's age, where a new account is to be held to less.
 */
export function allowed(rule: RuleName, who: string, options: { createdAt?: Date | null; now?: number } = {}): boolean {
  const now = options.now ?? Date.now();
  const { max, perMs } = RULES[rule];
  sweep(now);
  const key = `${rule}:${who}`;
  const times = (state.windows.get(key) ?? []).filter((time) => now - time < perMs);
  if (times.length >= limitFor(max, options.createdAt, now)) {
    state.windows.set(key, times);
    return false;
  }
  times.push(now);
  state.windows.set(key, times);
  return true;
}

/** The same, as something to call and move on from: it throws the rule's own sentence when the limit is reached. */
export function take(rule: RuleName, who: string, options: { createdAt?: Date | null; now?: number } = {}): void {
  if (!allowed(rule, who, options)) throw new LimitError(RULES[rule].say);
}

/**
 * A key standing for a connection's address, for counting before anyone is signed in. The address itself is not
 * kept: the key cannot be turned back into it, and is different after every restart. Null when no address came.
 * Cloudflare's header first, which nobody can send past it; otherwise the last address in x-forwarded-for, the one the
 * nearest server added: those before it are whatever the sender wrote. (The counts live in memory, for that reason:
 * kept anywhere else they would be a list of who asked for what. A restart clears them, and nobody outside can restart it.)
 */
export function addressKey(headers: { get(name: string): string | null }): string | null {
  const address = (headers.get("cf-connecting-ip") ?? headers.get("x-forwarded-for")?.split(",").at(-1) ?? headers.get("x-real-ip") ?? "").trim();
  return address ? createHash("sha256").update(state.secret).update(address).digest("base64url").slice(0, 22) : null;
}

/** For tests: forget every count. */
export function resetLimits(): void {
  state.windows.clear();
  state.sweptAt = 0;
}
