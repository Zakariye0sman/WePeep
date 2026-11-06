// The app in other languages (lib/site/i18n.ts; the owner, 5 November 2026): the language chosen comes first, then the
// phone's, by what it prefers most, then English; a phrase with no translation yet is shown in English; and the words
// seen on every screen (the tabs, Home's feeds, a post's label, Settings' parts) are all translated. No database.
import { describe, expect, it } from "vitest";

import { APP_TABS } from "@/lib/site/app";
import { LANGUAGES, isLang, langFrom, translate } from "@/lib/site/i18n";
import { ES } from "@/lib/site/words-es";
import { STANCE_MEANING, STATUS_MEANING, STATUS_WORDS } from "@/lib/posts/labels";

describe("the language a page is in", () => {
  it("is the one chosen, else the phone's most preferred that the app has, else English", () => {
    expect(langFrom("es", "en-GB,en;q=0.9")).toBe("es");
    expect(langFrom(null, "es-MX,es;q=0.9,en;q=0.8")).toBe("es");
    expect(langFrom(null, "fr-FR,fr;q=0.9,es;q=0.5")).toBe("es");   // (French is not here yet: the next it reads)
    expect(langFrom(null, "en;q=0.4,es;q=0.9")).toBe("es");   // (by preference, not by order)
    expect(langFrom(null, "de-DE")).toBe("en");
    expect(langFrom("toString", "")).toBe("en");
    expect(langFrom(undefined, undefined)).toBe("en");
    expect(isLang("constructor")).toBe(false);
    expect(Object.keys(LANGUAGES)).toContain("en");
  });

  it("says a phrase in the language, or in English where there is no translation yet", () => {
    expect(translate("es", "Home")).toBe("Inicio");
    expect(translate("en", "Home")).toBe("Home");
    expect(translate("es", "A phrase nobody has translated")).toBe("A phrase nobody has translated");
  });
});

describe("the Spanish words", () => {
  it("are never empty, nor left the same as the English (but for words Spanish takes as they are)", () => {
    const same = new Set(["Clips", "Clip", "Legal"]);
    for (const [english, spanish] of Object.entries(ES)) {
      expect(spanish.trim(), english).not.toBe("");
      if (!same.has(english)) expect(spanish, english).not.toBe(english);
    }
  });

  it("cover what every screen shows: the tabs, Home's feeds, a post's label and what it means, and Settings' parts", () => {
    const everywhere = [
      ...APP_TABS.map((tab) => tab.label),
      "Following", "Nearby", "Breaking", "Search", "Follow", "Share",
      ...Object.values(STATUS_WORDS), "Opinion", ...Object.values(STATUS_MEANING), STANCE_MEANING.OPINION,
      "Safety", "Profile", "Content and feed", "Privacy", "Notifications", "Messages", "Blocked and muted", "Wellbeing", "Appearance", "Account",
    ];
    for (const phrase of everywhere) expect(ES[phrase], phrase).toBeTruthy();
  });
});
