import { APP_NAME } from "@/lib/site/app";

/**
 * The name as it is shown, at the foot of the website and as the app opens: typed in the app's own font (Figtree) in
 * the logo's green, with the logo itself as its last letter, the p (the owner, 5 November 2026: the app is called
 * WePeop, its name "typed in Figtree for now", with the logo as its p, until lettering of their own). `letters`: what
 * is typed, before the logo. How the two sit together is globals.css, "The name".
 */
export const WORDMARK = { letters: APP_NAME.slice(0, -1) } as const;
