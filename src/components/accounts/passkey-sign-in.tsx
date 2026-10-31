"use client";

// "Sign in with a passkey" (lib/accounts/passkeys.ts), where this phone or browser can use one. Nothing is typed: the
// phone offers the passkeys it holds for this site.
import { browserSupportsWebAuthn, startAuthentication } from "@simplewebauthn/browser";
import { useState, useSyncExternalStore } from "react";

import { passkeySignInAction, passkeySignInOptionsAction } from "@/app/passkey-actions";

const nothingChanges = () => () => {};

export function PasskeySignIn({ next }: { next: string }) {
  const works = useSyncExternalStore(nothingChanges, browserSupportsWebAuthn, () => false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!works) return null;

  async function signIn() {
    setBusy(true);
    setError(null);
    try {
      const asked = await passkeySignInOptionsAction();
      if (!("options" in asked)) return setError(asked.error ?? null);
      const answered = await passkeySignInAction(await startAuthentication({ optionsJSON: asked.options }));
      if (answered.error) return setError(answered.error);
      window.location.assign(next);
    } catch {
      // (cancelled on the phone, or it holds no passkey for this site)
      setError("That did not sign you in. You can try again, or use your email instead.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3" data-passkey-sign-in>
      <button type="button" onClick={signIn} disabled={busy} className="button min-h-12 w-full rounded-full">
        {busy ? "Waiting for your passkey…" : "Sign in with a passkey"}
      </button>
      {error ? <p role="alert" className="error mt-2">{error}</p> : null}
    </div>
  );
}
