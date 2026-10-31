"use server";

// Passkeys, as server functions (lib/accounts/passkeys.ts). Apart from app/actions.ts so that what checks a passkey is
// loaded only by the two pages that offer one. Each answer is tied to its question by a cookie that lasts minutes.
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { refresh } from "next/cache";
import { cookies, headers } from "next/headers";

import { cookieOptions, PASSKEY_COOKIE, SESSION_COOKIE } from "@/lib/accounts/on-this-phone";
import { beginAddingPasskey, beginPasskeySignIn, finishAddingPasskey, finishPasskeySignIn, PasskeyError, removePasskey } from "@/lib/accounts/passkeys";
import { requireViewer } from "@/lib/accounts/session";
import { addressKey, LimitError, take } from "@/lib/moderation/limits";

const SETTINGS = "/settings#settings-safety";

export type Said = { error?: string };

/** What a refused step says; anything else is not the person's to read. */
function said(error: unknown): Said {
  if (error instanceof PasskeyError || error instanceof LimitError) return { error: error.message };
  throw error;
}

/** What the phone is to be asked, to sign in. Slowed from one connection, as sign-in links are. */
export async function passkeySignInOptionsAction(): Promise<{ options: PublicKeyCredentialRequestOptionsJSON } | Said> {
  try {
    const from = addressKey(await headers());
    if (from) take("passkeySignIn", from);
    const { options, challengeId, expires } = await beginPasskeySignIn();
    (await cookies()).set(PASSKEY_COOKIE, challengeId, cookieOptions(expires));
    return { options };
  } catch (error) {
    return said(error);
  }
}

/** Signs in with the phone's answer. */
export async function passkeySignInAction(response: AuthenticationResponseJSON): Promise<Said> {
  const jar = await cookies();
  const challengeId = jar.get(PASSKEY_COOKIE)?.value;
  jar.delete(PASSKEY_COOKIE);
  try {
    const { token, expires } = await finishPasskeySignIn(challengeId, response);
    jar.set(SESSION_COOKIE, token, cookieOptions(expires));
    return {};
  } catch (error) {
    return said(error);
  }
}

/** What the phone is to be asked, to add a passkey. */
export async function passkeyAddOptionsAction(): Promise<{ options: PublicKeyCredentialCreationOptionsJSON } | Said> {
  const viewer = await requireViewer(SETTINGS);
  try {
    take("settings", viewer.id);
    const jar = await cookies();
    const { options, challengeId, expires } = await beginAddingPasskey(viewer.id, jar.get(SESSION_COOKIE)?.value ?? null);
    jar.set(PASSKEY_COOKIE, challengeId, cookieOptions(expires));
    return { options };
  } catch (error) {
    return said(error);
  }
}

/** Adds the passkey the phone made. */
export async function passkeyAddAction(response: RegistrationResponseJSON, name: string): Promise<Said> {
  const viewer = await requireViewer(SETTINGS);
  const jar = await cookies();
  const challengeId = jar.get(PASSKEY_COOKIE)?.value;
  jar.delete(PASSKEY_COOKIE);
  try {
    await finishAddingPasskey(viewer.id, challengeId, response, String(name ?? ""));
  } catch (error) {
    return said(error);
  }
  refresh();
  return {};
}

/** Removes one of their passkeys. */
export async function removePasskeyAction(form: FormData): Promise<void> {
  const viewer = await requireViewer(SETTINGS);
  await removePasskey(viewer.id, String(form.get("id") ?? ""));
  refresh();
}
