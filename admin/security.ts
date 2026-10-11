// Who may use the admin portal, and how the rest of this computer, and the web, are kept out of it.
//
//   - It answers only at 127.0.0.1 (the program listens nowhere else, so prosophic.com and the rest of the network
//     cannot reach it), and only to requests addressed to 127.0.0.1 or localhost on its own port: a page elsewhere that
//     points a name of its own at this computer is turned away.
//   - It opens with a key: a long random one, made on its first start and kept in .admin-key (never committed). The
//     link with the key is printed when it starts; following it once leaves a cookie in that browser, and the key is
//     taken out of the address. Without the cookie, nothing is shown.
//   - What changes something is a form sent from its own pages: the cookie is sent only by those pages
//     (SameSite=Strict), every form carries a token made from the key, and a form from another site is refused.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const KEY_FILE = ".admin-key";
export const COOKIE = "prosophic_admin";

/** The portal's key: made on its first start, then read from its file. */
export function loadKey(file = KEY_FILE): string {
  if (existsSync(file)) {
    const kept = readFileSync(file, "utf8").trim();
    if (kept.length >= 32) return kept;
  }
  const key = randomBytes(32).toString("base64url");
  writeFileSync(file, `${key}\n`, { mode: 0o600 });
  return key;
}

const signed = (key: string, what: string) => createHmac("sha256", key).update(what).digest("base64url");
/** What the cookie holds. Made from the key, so it still works after the portal is started again. */
export const sessionToken = (key: string) => signed(key, "session");
/** What every form carries. */
export const formToken = (key: string) => signed(key, "form");

/** Two secrets compared without the time it takes saying how much of them matched. */
export function same(given: string | null | undefined, expected: string): boolean {
  if (typeof given !== "string") return false;
  const [a, b] = [Buffer.from(given), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The addresses the portal answers to: this computer, by number or by name, on its port. */
export function hostAllowed(host: string | undefined, port: number): boolean {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

/** Where a form may come from: the portal's own pages. (A program that is not a browser sends no Origin; it still needs the cookie and the token.) */
export function originAllowed(origin: string | undefined, port: number): boolean {
  return origin === undefined || origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
}

/** One cookie's value, from a request's Cookie header. */
export function cookieFrom(header: string | undefined, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return null;
}
