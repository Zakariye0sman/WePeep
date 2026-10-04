// Development only: where a sign-in link goes when no mail server is configured. It is written to the terminal and to
// .dev-mail/ in the project folder, so signing in works on a developer's machine (and in the end-to-end tests) without
// sending anything. In production a mail server is required and this is never used.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const OUTBOX = path.join(process.cwd(), ".dev-mail");

export type DevMail = { to: string; url: string; at: string };

/**
 * Whether asking for a sign-in link by email can work here: there is a mail server to send it, or this is a
 * developer's machine (where the link is shown on the page instead). On a live site with no mail server it cannot,
 * and the sign-in page does not offer it: a form that always fails is worse than none.
 */
export function emailSignInWorks(): boolean {
  return mailIsConfigured() || process.env.NODE_ENV !== "production";
}

export function mailIsConfigured(): boolean {
  return Boolean(process.env.EMAIL_SERVER_HOST);
}

/** May the link be shown on the page instead of emailed? Never in production. */
export function devMailAllowed(): boolean {
  return process.env.NODE_ENV !== "production" && !mailIsConfigured();
}

export async function writeDevMail(mail: DevMail): Promise<void> {
  await mkdir(OUTBOX, { recursive: true });
  await writeFile(path.join(OUTBOX, "latest.json"), JSON.stringify(mail, null, 2), "utf8");
  console.log(`\n[dev mail] sign-in link for ${mail.to}:\n${mail.url}\n`);
}

export async function latestDevMail(to: string): Promise<DevMail | null> {
  if (!devMailAllowed()) return null;
  try {
    const mail = JSON.parse(await readFile(path.join(OUTBOX, "latest.json"), "utf8")) as DevMail;
    return mail.to.toLowerCase() === to.toLowerCase() ? mail : null;
  } catch {
    return null;
  }
}
