// The panic button and emergency contacts (the owner's spec, 29 October 2026: "Panic button: lock the app, log out or
// hide recent posts"; "Emergency contacts alerted when the panic button is used"; "Make the most important safety
// options reachable in two taps or fewer").
//
// What it does is chosen beforehand in Settings, Safety (all on unless switched off): hide their posts of the last
// PANIC_HIDES_HOURS (shown again from their profile when it is safe: lib/posts/hidden.ts), tell their emergency contacts,
// and sign them out everywhere. On the phone itself (components/safety/panic-button.tsx) it also locks the app, when an
// app lock is set, and can clear what waits on the phone to be sent. Pressed by holding the button: one tap cannot set it off.
//
// Emergency contacts are up to EMERGENCY_CONTACTS_MAX people on WePeop, each told when they are made one. Sending a
// text message to a phone number would need a paid service: the owner's to decide (docs/decisions/news-app-spec.md).
import { translate, type Words } from "@/lib/site/i18n";
import { db } from "@/lib/db";
import { discardPartsOf } from "@/lib/media/parts";
import { notify } from "@/lib/notifications";
import { hideRecent } from "@/lib/posts/hidden";

export const PANIC_HIDES_HOURS = 24;
export const EMERGENCY_CONTACTS_MAX = 3;

export class SafetyError extends Error {}

export type PanicDone = { hidden: number; told: number; signedOut: boolean };

export type PanicChoices = { panicHide: boolean; panicTell: boolean; panicSignOut: boolean };

/** What the panic button will do, in words (under the button, on the You screen and in Settings). */
export function panicDoes(choices: PanicChoices, contacts: number, t: Words = (phrase, values) => translate("en", phrase, values)): string {
  const parts = [
    choices.panicHide ? t("hides your posts of the last {hours} hours", { hours: PANIC_HIDES_HOURS }) : null,
    choices.panicTell && contacts ? (contacts === 1 ? t("tells your emergency contact") : t("tells your {count} emergency contacts", { count: contacts })) : null,
    choices.panicSignOut ? t("signs you out everywhere") : null,
    t("locks the app if you set a lock"),
  ].filter((part): part is string => Boolean(part));
  const list = parts.length > 1 ? t("{some} and {last}", { some: parts.slice(0, -1).join(", "), last: parts.at(-1) ?? "" }) : parts[0];
  return t("Hold it for a moment: it {list}.", { list });
}

/** Does what the person chose their panic button to do. */
export async function panic(userId: string, now = new Date()): Promise<PanicDone> {
  const person = await db.user.findUnique({ where: { id: userId }, select: { panicHide: true, panicTell: true, panicSignOut: true } });
  // (always: a large file still on its way is the file as sent, with where it was made: lib/media/parts.ts)
  await discardPartsOf(userId).catch((error: unknown) => console.error("parts of an upload could not be removed", error));
  if (!person) throw new SafetyError("Sign in first.");
  const hidden = person.panicHide ? await hideRecent(userId, new Date(now.getTime() - PANIC_HIDES_HOURS * 3_600_000)) : 0;
  let told = 0;
  if (person.panicTell) {
    const contacts = await db.emergencyContact.findMany({ where: { userId }, select: { contactId: true } });
    for (const { contactId } of contacts) {
      // (always told, whatever they switched off: lib/notifications ALWAYS_TOLD)
      if (await notify({ userId: contactId, kind: "PANIC", actorId: userId })) told += 1;
    }
  }
  if (person.panicSignOut) await db.session.deleteMany({ where: { userId } });
  return { hidden, told, signedOut: person.panicSignOut };
}

/** Makes someone on WePeop (by username) an emergency contact; they are told. */
export async function addContact(userId: string, username: string): Promise<void> {
  const name = username.trim().replace(/^@/, "").toLowerCase();
  const contact = await db.user.findFirst({ where: { username: name }, select: { id: true } });
  if (!contact) throw new SafetyError(`There is nobody on WePeop called @${name}.`);
  if (contact.id === userId) throw new SafetyError("You cannot be your own emergency contact.");
  if (await db.block.count({ where: { OR: [{ blockerId: userId, blockedId: contact.id }, { blockerId: contact.id, blockedId: userId }] } })) throw new SafetyError(`@${name} cannot be your emergency contact.`);
  const count = await db.emergencyContact.count({ where: { userId } });
  if (count >= EMERGENCY_CONTACTS_MAX) throw new SafetyError(`You have ${EMERGENCY_CONTACTS_MAX} emergency contacts. Take one off first.`);
  const had = await db.emergencyContact.findUnique({ where: { userId_contactId: { userId, contactId: contact.id } }, select: { userId: true } });
  if (had) return;
  await db.emergencyContact.create({ data: { userId, contactId: contact.id } });
  await notify({ userId: contact.id, kind: "EMERGENCY_CONTACT", actorId: userId });
}

export async function removeContact(userId: string, contactId: string): Promise<void> {
  await db.emergencyContact.deleteMany({ where: { userId, contactId } });
}

export function contactsOf(userId: string) {
  return db.emergencyContact.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { contactId: true, contact: { select: { username: true, displayName: true } } } });
}
