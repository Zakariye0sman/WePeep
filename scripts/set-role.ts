// For the person who runs the site: says what an account may do.
//
//   npm run account:role -- <username or email>                 shows the account's role
//   npm run account:role -- <username or email> ADMIN           makes it an administrator
//   npm run account:role -- <username or email> MODERATOR       makes it a moderator
//   npm run account:role -- <username or email> USER            takes either away
//
// A moderator works the moderation queue (/moderation). An administrator can do that too, and reads the feedback
// people send (/feedback/inbox). There is no page for this on the site, on purpose: it is done from the server, here
// or in the admin portal (admin/, README.md "The admin portal").
import "dotenv/config";

const ROLES = ["USER", "MODERATOR", "ADMIN"] as const;

async function main() {
  const [who, wanted] = process.argv.slice(2);
  const role = ROLES.find((known) => known === (wanted ?? "").toUpperCase());
  if (!who || (wanted && !role)) {
    console.log("Usage: npm run account:role -- <username or email> [USER | MODERATOR | ADMIN]");
    process.exitCode = 1;
    return;
  }
  const { db } = await import("@/lib/db");
  const name = who.trim().toLowerCase().replace(/^@/, "");
  const user = await db.user.findFirst({ where: name.includes("@") ? { email: name } : { username: name }, select: { id: true, username: true, role: true } });
  if (!user) {
    console.log(`There is no account for "${who}". (The account must have signed in to the site once.)`);
    process.exitCode = 1;
    return;
  }
  // (the email address is not printed: it is whatever was typed, or it was not asked for)
  const label = `@${user.username ?? "(no username yet)"}`;
  if (!role) {
    console.log(`${label} is ${user.role}.`);
    return;
  }
  if (role === user.role) {
    console.log(`${label} is already ${role}. Nothing changed.`);
    return;
  }
  await db.user.update({ where: { id: user.id }, data: { role } });
  console.log(`${label} was ${user.role} and is now ${role}. It takes effect the next time they load a page.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
