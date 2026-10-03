// How Auth.js reads and writes accounts and sessions in the database: Prisma's adapter, with one correction.
//
// Ending a session that is already gone must not be an error. A browser can still hold the cookie of a session the
// server has ended: a sign-out whose answer never arrived (a dropped connection), or a session ended from elsewhere.
// Auth.js then asks for that session to be deleted, at sign-out and again at the next sign-in. The stock adapter throws
// when there is nothing to delete, which Auth.js reports as "sign-in is not set up correctly", and the person cannot
// sign in until they clear their cookies. Here, deleting a session that is not there simply does nothing.
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { Adapter } from "next-auth/adapters";

import { db } from "@/lib/db";

export function authAdapter(): Adapter {
  // (the generated client is this project's own; the adapter only needs the tables Auth.js defines)
  const adapter = PrismaAdapter(db as unknown as Parameters<typeof PrismaAdapter>[0]);
  return {
    ...adapter,
    async deleteSession(sessionToken) {
      await db.session.deleteMany({ where: { sessionToken } });
    },
  };
}
