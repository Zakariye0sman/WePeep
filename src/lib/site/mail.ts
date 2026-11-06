// Email from WePeop besides the sign-in link (src/auth.ts sends that): the daily briefing, to someone who asked for it by
// email (lib/posts/briefing.ts). The same mail server as the sign-in link (EMAIL_SERVER_*, EMAIL_FROM). With none, nothing
// is sent, and Settings does not offer it (lib/accounts/dev-mail.ts mailIsConfigured).
import { createTransport } from "nodemailer";

import { mailIsConfigured } from "@/lib/accounts/dev-mail";

export type Mail = { to: string; subject: string; text: string; html?: string; headers?: Record<string, string> };

/** Sends it: whether it went. */
export async function sendMail(mail: Mail): Promise<boolean> {
  if (!mailIsConfigured()) return false;
  await createTransport({
    host: process.env.EMAIL_SERVER_HOST,
    port: Number(process.env.EMAIL_SERVER_PORT ?? 587),
    auth: { user: process.env.EMAIL_SERVER_USER ?? "", pass: process.env.EMAIL_SERVER_PASSWORD ?? "" },
  }).sendMail({ from: process.env.EMAIL_FROM ?? "WePeop <no-reply@localhost>", ...mail });
  return true;
}
