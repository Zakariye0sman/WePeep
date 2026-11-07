import { APP_NAME } from "@/lib/site/app";

/**
 * The name as it is shown, at the foot of the website and as the app opens: the logo's "We" (components/shell/logo.tsx),
 * then the rest of the name typed in the app's own font (Figtree) in the logo's green (the owner, 7 November 2026: the
 * logo is the "We" of the app's icon; until then it was a P, the name's last letter). `letters`: what is typed, after
 * the logo. How the two sit together is globals.css, "The name".
 */
export const WORDMARK = { letters: APP_NAME.slice(2) } as const;
