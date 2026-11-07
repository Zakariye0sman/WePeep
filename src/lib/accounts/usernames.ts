// What a username may be. It is the public handle, and it may be a pseudonym: nothing asks for a real name.
import { z } from "zod";

/** Names that would read as the site speaking, or collide with an address of the site. */
export const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "moderator", "mod", "prosophic", "wepeop", "staff", "support", "system", "ai", "factcheck", "official",
  "new", "debate", "local", "rules", "signin", "signout", "welcome", "api", "post", "u", "about", "help", "null", "undefined",
]);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, "3 to 30 lowercase letters, digits or underscores.")
  .refine((name) => !RESERVED_USERNAMES.has(name), "That username is not available.");

export const displayNameSchema = z
  .string()
  .transform((name) => name.replace(/\s+/g, " ").trim())
  .pipe(z.string().max(60, "60 characters at most."));
