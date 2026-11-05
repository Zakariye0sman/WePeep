"use client";

// Looking for friends among one's contacts (lib/social/find.ts). The phone's contact picker where it has one (Chrome on
// Android; only the contacts chosen are read), or addresses pasted in. Fingerprints go to the site, made here; the
// addresses do not leave the phone.
import { useState, useSyncExternalStore } from "react";

import { Avatar } from "@/components/people/avatar";
import { FollowButton } from "@/components/people/follow-button";

type Found = { id: string; username: string; displayName: string | null; avatarId: string | null; following: boolean };
type Picker = { select: (properties: string[], options: { multiple: boolean }) => Promise<{ email?: string[] }[]> };

const ADDRESS = /[^\s,;<>"']+@[^\s,;<>"']+\.[^\s,;<>"']+/g;

const fingerprint = async (email: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase()));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

const pickerOf = (): Picker | null => (typeof navigator !== "undefined" && "contacts" in navigator ? (navigator as unknown as { contacts: Picker }).contacts : null);
const never = () => () => undefined;

export function FindFriends() {
  const canPick = useSyncExternalStore(never, () => pickerOf() !== null, () => false);
  const [pasted, setPasted] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);

  async function look(addresses: string[]) {
    setProblem(null);
    if (!addresses.length) return setProblem("There are no email addresses in that.");
    setLooking(true);
    try {
      const fingerprints = await Promise.all([...new Set(addresses)].slice(0, 500).map(fingerprint));
      const answer = await fetch("/api/people/find", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fingerprints }) });
      const said = (await answer.json().catch(() => null)) as { people?: Found[]; error?: string } | null;
      if (!answer.ok || !said?.people) throw new Error(said?.error ?? "That could not be done just now. Please try again.");
      setFound(said.people);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That could not be done just now. Please try again.");
    } finally {
      setLooking(false);
    }
  }

  async function pick() {
    try {
      const chosen = (await pickerOf()?.select(["email"], { multiple: true })) ?? [];
      await look(chosen.flatMap((contact) => contact.email ?? []));
    } catch {
      setProblem("Your contacts could not be opened. You can paste addresses instead.");
    }
  }

  return (
    <div className="card mt-2 space-y-3 p-4" data-find-friends>
      <p>Find people you know among those who chose to be found by their email address. Your contacts are never sent or kept: your phone sends fingerprints of the addresses, and nothing of them stays.</p>
      {canPick ? <button type="button" className="button button-primary" disabled={looking} onClick={() => void pick()}>Choose from your contacts</button> : null}
      <div>
        <label htmlFor="find-addresses" className="label">{canPick ? "Or paste email addresses" : "Paste email addresses"}</label>
        <textarea id="find-addresses" rows={3} value={pasted} onChange={(event) => setPasted(event.target.value)} className="field" />
        <button type="button" className="button button-small mt-2" disabled={looking || !pasted.trim()} onClick={() => void look(pasted.match(ADDRESS) ?? [])}>{looking ? "Looking…" : "Look"}</button>
      </div>
      {problem ? <p role="alert" className="error">{problem}</p> : null}
      {found ? (
        found.length ? (
          <ul className="divide-y divide-rule" data-found>
            {found.map((person) => (
              <li key={person.id} className="flex items-center gap-3 py-2">
                <Avatar person={person} size={36} />
                <a href={`/u/${person.username}`} className="min-w-0 flex-1 truncate font-semibold hover:underline">{person.displayName || `@${person.username}`}</a>
                <FollowButton kind="user" id={person.id} following={person.following} returnTo="/search#people-you-know" what={`@${person.username}`} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-soft">Nobody among those has chosen to be found.</p>
        )
      ) : null}
    </div>
  );
}
