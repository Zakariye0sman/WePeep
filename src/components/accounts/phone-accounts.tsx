"use client";

// The accounts on this phone (lib/accounts/on-this-phone.ts): switching to one, adding one, and signing them all out. Each ends in a
// whole new page, so that nothing on the screen still belongs to the account that was in use.
import { useTransition } from "react";

import { addAccountAction, signOutPhoneAction, switchAccountAction } from "@/app/actions";

type Look = { className: string; children: React.ReactNode };

/**
 * A whole new page, on purpose: the router's soft move would keep what the screen's parts hold (the outbox, the live
 * connection, what was being written) from the account that was in use.
 */
function newPage(to: string) {
  window.location.assign(to);
}

export function SwitchAccount({ userId, className, children }: Look & { userId: string }) {
  const [busy, start] = useTransition();
  return (
    <button type="button" className={className} disabled={busy} onClick={() => start(async () => newPage((await switchAccountAction(userId)) ? "/" : "/you"))}>
      {children}
    </button>
  );
}

export function AddAccount({ className, children }: Look) {
  const [busy, start] = useTransition();
  return (
    <button type="button" className={className} disabled={busy} onClick={() => start(async () => newPage((await addAccountAction()) ? "/signin?callbackUrl=%2Fyou" : "/you"))}>
      {children}
    </button>
  );
}

export function SignOutPhone({ className, children }: Look) {
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={() =>
        start(async () => {
          await signOutPhoneAction();
          newPage("/");
        })
      }
    >
      {children}
    </button>
  );
}
