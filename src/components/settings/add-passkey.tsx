"use client";

// Adding a passkey in Settings, Safety (lib/accounts/passkeys.ts). Only just after signing in: `fresh` says so here, and
// the server checks it again.
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import { useState, useSyncExternalStore } from "react";

import { passkeyAddAction, passkeyAddOptionsAction } from "@/app/passkey-actions";

const nothingChanges = () => () => {};

export function AddPasskey({ fresh, freshMinutes, nameMax }: { fresh: boolean; freshMinutes: number; nameMax: number }) {
  const works = useSyncExternalStore(nothingChanges, browserSupportsWebAuthn, () => false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  if (!works) return <p className="hint mt-2">This browser cannot make a passkey.</p>;
  if (!fresh) return <p className="hint mt-2">For your safety, a passkey can be added only within {freshMinutes} minutes of signing in. Sign out, sign in again, and come back here.</p>;

  async function add() {
    setBusy(true);
    setSaid(null);
    try {
      const asked = await passkeyAddOptionsAction();
      if (!("options" in asked)) return setSaid(asked.error ?? null);
      const answered = await passkeyAddAction(await startRegistration({ optionsJSON: asked.options }), name);
      if (answered.error) return setSaid(answered.error);
      setName("");
      setSaid("Your passkey is added. You can sign in with it now.");
    } catch (error) {
      // (cancelled on the phone, or this phone has one for this account already)
      setSaid(error instanceof Error && error.name === "InvalidStateError" ? "This phone already has a passkey for your account." : "No passkey was added. You can try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 space-y-2" data-acts data-add-passkey>
      <label htmlFor="passkey-name" className="label">A name for it (optional)</label>
      <input id="passkey-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={nameMax} placeholder="My phone" className="field" />
      <button type="button" onClick={add} disabled={busy} className="button">{busy ? "Waiting for your phone…" : "Add a passkey"}</button>
      {said ? <p role="status" className="text-sm">{said}</p> : null}
    </div>
  );
}
