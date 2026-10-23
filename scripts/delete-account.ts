// For the person who runs the site: deletes an account someone asked by email to have deleted.
//
//   npm run account:delete -- <username or email>          shows what would be deleted
//   npm run account:delete -- <username or email> --yes    deletes it
//
// It does exactly what "Delete your account" on a profile does (src/lib/accounts/deletion.ts), and cannot be undone.
import "dotenv/config";

async function main() {
  const [who, confirm] = process.argv.slice(2);
  if (!who) {
    console.log("Usage: npm run account:delete -- <username or email> [--yes]");
    process.exitCode = 1;
    return;
  }
  const { db } = await import("@/lib/db");
  const { deleteAccount } = await import("@/lib/accounts/deletion");
  const wanted = who.trim().toLowerCase().replace(/^@/, "");
  const user = await db.user.findFirst({
    where: wanted.includes("@") ? { email: wanted } : { username: wanted },
    select: { id: true, username: true, createdAt: true, _count: { select: { posts: true, evidence: true, counterEvidence: true, media: true } } },
  });
  if (!user) {
    console.log(`There is no account for "${who}".`);
    process.exitCode = 1;
    return;
  }
  // (the email address is not printed: it is whatever was typed, or it was not asked for)
  console.log(`Account @${user.username ?? "(no username yet)"}, created ${user.createdAt.toISOString().slice(0, 10)}:`);
  console.log(`  ${user._count.posts} posts and replies, ${user._count.evidence + user._count.counterEvidence} pieces of evidence, ${user._count.media} uploaded files.`);
  if (confirm !== "--yes") {
    console.log("Nothing was deleted. Add --yes to delete this account and everything above, for good.");
    return;
  }
  await deleteAccount(user.id);
  console.log("Deleted.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
