// For the person who runs the site: says who checks posts (the owner's spec, 29 October 2026: "verifier roles (trained
// reviewers, trusted community members, partner newsrooms)").
//
//   npm run account:verifier -- <username or email>                 shows whether the account is a verifier
//   npm run account:verifier -- <username or email> REVIEWER        a reviewer trained for it
//   npm run account:verifier -- <username or email> COMMUNITY       a trusted member of the community
//   npm run account:verifier -- <username or email> NEWSROOM        a partner newsroom
//   npm run account:verifier -- <username or email> NONE            takes it away
//
// A verifier labels posts Verified, Disputed or False, with what was checked and the sources, and decides appeals
// (/verify, lib/posts/verification.ts). Moderators and administrators can verify as reviewers without this. As with
// roles, there is no page for it on the site, on purpose: it is done from the server.
import "dotenv/config";

const KINDS = ["REVIEWER", "COMMUNITY", "NEWSROOM"] as const;

async function main() {
  const [who, wanted] = process.argv.slice(2);
  const asked = (wanted ?? "").toUpperCase();
  const kind = KINDS.find((known) => known === asked);
  if (!who || (wanted && !kind && asked !== "NONE")) {
    console.log("Usage: npm run account:verifier -- <username or email> [REVIEWER | COMMUNITY | NEWSROOM | NONE]");
    process.exitCode = 1;
    return;
  }
  const { db } = await import("@/lib/db");
  const name = who.trim().toLowerCase().replace(/^@/, "");
  const user = await db.user.findFirst({ where: name.includes("@") ? { email: name } : { username: name }, select: { id: true, username: true, verifierAs: true } });
  if (!user) {
    console.log(`There is no account for "${who}". (The account must have signed in to the site once.)`);
    process.exitCode = 1;
    return;
  }
  const label = `@${user.username ?? "(no username yet)"}`;
  const now = user.verifierAs ?? "not a verifier";
  if (!wanted) {
    console.log(`${label} is ${now}.`);
    return;
  }
  const next = kind ?? null;
  if (next === user.verifierAs) {
    console.log(`${label} is already ${now}. Nothing changed.`);
    return;
  }
  await db.user.update({ where: { id: user.id }, data: { verifierAs: next } });
  console.log(`${label} was ${now} and is now ${next ?? "not a verifier"}. It takes effect the next time they load a page.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
