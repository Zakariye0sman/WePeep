// For the person who runs the site: says which accounts are official (the owner's spec, 29 October 2026: "Official
// responses section on events for statements from police, fire departments, or officials"). An official account's
// posts on an event are its "Official responses", above the reports (lib/events/page.ts), and say whose they are.
//
//   npm run account:official -- <username or email>                          shows whether the account is official
//   npm run account:official -- <username or email> "Ashby Vale Fire Service"  makes it official, as that body
//   npm run account:official -- <username or email> NONE                     takes it away
//
// Give it only once the body itself has been confirmed to run the account. As with roles, there is no page for it on
// the site, on purpose: it is done from the server.
import "dotenv/config";

async function main() {
  const [who, as] = process.argv.slice(2);
  if (!who) {
    console.log('Usage: npm run account:official -- <username or email> ["Name of the public body" | NONE]');
    process.exitCode = 1;
    return;
  }
  const { db } = await import("@/lib/db");
  const name = who.trim().toLowerCase().replace(/^@/, "");
  const user = await db.user.findFirst({ where: name.includes("@") ? { email: name } : { username: name }, select: { id: true, username: true, officialAs: true } });
  if (!user) {
    console.log(`There is no account for "${who}". (The account must have signed in to the site once.)`);
    process.exitCode = 1;
    return;
  }
  const label = `@${user.username ?? "(no username yet)"}`;
  const now = user.officialAs ? `official, as ${user.officialAs}` : "not official";
  if (!as) {
    console.log(`${label} is ${now}.`);
    return;
  }
  const next = as.trim().toUpperCase() === "NONE" ? null : as.trim().slice(0, 120);
  await db.user.update({ where: { id: user.id }, data: { officialAs: next } });
  console.log(`${label} was ${now} and is now ${next ? `official, as ${next}` : "not official"}.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
