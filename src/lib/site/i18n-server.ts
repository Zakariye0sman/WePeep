// The language of the page being drawn (lib/site/i18n.ts): the one the signed-in person chose, or their phone's. Read
// once for each page, however many parts of it ask.
import { headers } from "next/headers";
import { cache } from "react";

import { getViewer } from "@/lib/accounts/session";
import { db } from "@/lib/db";
import { isLang, langFrom, translate, type Lang, type Words } from "@/lib/site/i18n";

export const currentLang = cache(async (): Promise<Lang> => {
  const viewer = await getViewer();
  const chosen = viewer ? (await db.user.findUnique({ where: { id: viewer.id }, select: { language: true } }))?.language : null;
  return langFrom(chosen, (await headers()).get("accept-language"));
});

/** Words for a server page: each English phrase in the page's language (or English, where there is none yet). */
export async function serverT(): Promise<Words> {
  const lang = await currentLang();
  return (phrase, values) => translate(lang, phrase, values);
}

/** The language someone chose, kept with their account; null: their phone's. */
export async function chooseLanguage(userId: string, chosen: string | null): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { language: isLang(chosen) ? chosen : null } });
}
