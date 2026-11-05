// Sign-in (Auth.js): a link emailed to the person, or Google or Apple when they are configured. There are no passwords.
//
// An account is an email address (how someone signs in; never shown) and, chosen right after the first sign-in, a
// username (the public handle; a pseudonym is fine). Sessions are rows in the database, so signing out really ends one.
// A passkey is the one way in that is not Auth.js's: lib/accounts/passkeys.ts says why, and makes the same rows.
import NextAuth, { type DefaultSession } from "next-auth";
import type { Provider } from "next-auth/providers";
import Apple from "next-auth/providers/apple";
import Google from "next-auth/providers/google";
import Nodemailer from "next-auth/providers/nodemailer";
import { createTransport } from "nodemailer";

import { appleIsConfigured as appleSettingsAreThere, currentAppleSecret } from "@/lib/accounts/apple";
import { authAdapter } from "@/lib/accounts/auth-adapter";
import { emailWasChecked } from "@/lib/accounts/checked-email";
import { unpauseAccount } from "@/lib/accounts/pause";
import { db } from "@/lib/db";
import { mailIsConfigured, writeDevMail } from "@/lib/accounts/dev-mail";
import { notify } from "@/lib/notifications";
import { SESSION_DAYS, SIGNIN_LINK_MINUTES } from "@/lib/site";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      username: string | null;
      displayName: string | null;
      avatarId: string | null;
      role: "USER" | "MODERATOR" | "ADMIN";
      /** Under 17, and whether a parent has yet to agree (lib/accounts/teens.ts). */
      teen: boolean;
      awaitingParent: boolean;
    } & DefaultSession["user"];
  }
}

const from = process.env.EMAIL_FROM ?? "WePeop <no-reply@localhost>";
const server = {
  host: process.env.EMAIL_SERVER_HOST ?? "localhost",
  port: Number(process.env.EMAIL_SERVER_PORT ?? 587),
  auth: { user: process.env.EMAIL_SERVER_USER ?? "", pass: process.env.EMAIL_SERVER_PASSWORD ?? "" },
};

export const googleIsConfigured = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
export const appleIsConfigured = appleSettingsAreThere();
/** Whether the site is reached over https (the live site), where cookies can be marked for it. */
const overHttps = (process.env.AUTH_URL ?? "").startsWith("https://");

const providers: Provider[] = [
  Nodemailer({
    server,
    from,
    maxAge: SIGNIN_LINK_MINUTES * 60,   // a sign-in link works for a quarter of an hour, once
    async sendVerificationRequest({ identifier, url }) {
      if (!mailIsConfigured()) {
        if (process.env.NODE_ENV === "production") throw new Error("No mail server is configured: the sign-in link cannot be sent.");
        await writeDevMail({ to: identifier, url, at: new Date().toISOString() });
        return;
      }
      const host = new URL(url).host;
      await createTransport(server).sendMail({
        to: identifier,
        from,
        subject: `Sign in to WePeop`,
        text: `Sign in to WePeop (${host}):\n\n${url}\n\nThis link works once, for ${SIGNIN_LINK_MINUTES} minutes. If you did not ask for it, ignore this email: nothing happens without the link.`,
      });
    },
  }),
];
// Someone who joined with an email link and later chooses Google with the same address reaches the same account:
// Google has checked that the address is theirs, just as the emailed link does.
if (googleIsConfigured) providers.push(Google({ allowDangerousEmailAccountLinking: true }));
// Apple, the same way: it too has checked that the address is the person's. Only the email address is asked for, not
// the name (an account here is a username, and a pseudonym is fine), and none of what Apple sends is shown.
if (appleIsConfigured) {
  providers.push(
    Apple({
      clientId: process.env.AUTH_APPLE_ID,
      // (Apple's "secret" is a token the site signs itself, good for some months: read afresh each time, so that a
      // site left running for a year is never caught with an old one. See lib/accounts/apple.ts.)
      get clientSecret() {
        return currentAppleSecret();
      },
      authorization: { params: { scope: "email", response_mode: "form_post" } },
      profile: (profile) => ({ id: profile.sub, name: null, email: profile.email, image: null }),
      allowDangerousEmailAccountLinking: true,
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: authAdapter(),
  session: { strategy: "database", maxAge: SESSION_DAYS * 24 * 60 * 60 },
  trustHost: true,
  providers,
  pages: { signIn: "/signin", verifyRequest: "/signin/check-email", error: "/signin" },
  // Apple sends its answer back as a form posted from apple.com, and a browser leaves a site's ordinary cookies out
  // of a request that another site started that way. The three short-lived cookies that tie the answer to the
  // sign-in it belongs to (and say where to go afterwards) are therefore marked to be sent with it. Only where
  // Apple is offered, and only over https, which such a mark needs. The session cookie itself is never marked so.
  cookies:
    appleIsConfigured && overHttps
      ? {
          state: { options: { sameSite: "none", secure: true } },
          nonce: { options: { sameSite: "none", secure: true } },
          callbackUrl: { options: { sameSite: "none", secure: true } },
        }
      : undefined,
  // Security notices (lib/notifications/index.ts; they cannot be switched off). A sign-in to an account that already
  // existed is told to that account, so that a sign-in its owner did not make is seen; so is a new way of signing in
  // being added to it. Nothing about the device or the connection is kept: only that it happened, and when.
  // Signing in to a paused account brings it back (lib/accounts/pause.ts).
  events: {
    async signIn({ user, isNewUser }) {
      if (!user.id || isNewUser) return;
      await notify({ userId: user.id, kind: "SIGN_IN" }).catch((error: unknown) => console.error("a sign-in could not be noted", error));
      const back = await unpauseAccount(user.id).catch((error: unknown) => (console.error("a paused account could not be brought back", error), null));
      if (back !== null) await notify({ userId: user.id, kind: "ACCOUNT", detail: "Welcome back: your profile and posts can be seen again" }).catch(() => undefined);
    },
    async linkAccount({ user, account }) {
      if (!user.id) return;
      // (an account being made with Google or Apple links it at once: that is not news to anyone)
      const row = await db.user.findUnique({ where: { id: user.id }, select: { createdAt: true } }).catch(() => null);
      if (!row || Date.now() - row.createdAt.getTime() < 5 * 60_000) return;
      const name = account.provider === "google" ? "Google" : account.provider === "apple" ? "Apple" : account.provider;
      await notify({ userId: user.id, kind: "ACCOUNT", detail: `Signing in with ${name} was added to your account` }).catch((error: unknown) => console.error("a linked account could not be noted", error));
    },
  },
  callbacks: {
    signIn({ account, profile }) {
      return account?.provider === "google" || account?.provider === "apple" ? emailWasChecked(profile) : true;
    },
    session({ session, user }) {
      const row = user as typeof user & { username?: string | null; displayName?: string | null; avatarId?: string | null; role?: "USER" | "MODERATOR" | "ADMIN"; teen?: boolean; awaitingParent?: boolean };
      session.user.id = user.id;
      session.user.username = row.username ?? null;
      session.user.displayName = row.displayName ?? null;
      session.user.avatarId = row.avatarId ?? null;   // (their picture: shown in the top bar and on the You screen)
      session.user.role = row.role ?? "USER";
      session.user.teen = row.teen === true;
      session.user.awaitingParent = row.awaitingParent === true;
      return session;
    },
  },
});
