// Makes a certificate for signing Content Credentials on this computer, in .c2pa/ (which is never committed):
//   npx tsx scripts/make-c2pa-cert.ts
// then, in .env:
//   C2PA_SIGN_CERT=.c2pa/sign-cert.pem
//   C2PA_SIGN_KEY=.c2pa/sign-key.pem
//
// It is for development. Files signed with it check as unchanged since Prosophic published them, but a checker such
// as contentcredentials.org/verify will say the signer is not recognised: nobody else has vouched for a certificate
// made here. The live site needs one bought from an authority on the C2PA trust list (docs/features/posts.md, "Content Credentials (C2PA)").
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { makeSigningCertificate } from "./lib/c2pa-cert";

async function main() {
  const folder = path.resolve(".c2pa");
  const files = { chain: path.join(folder, "sign-cert.pem"), key: path.join(folder, "sign-key.pem"), authority: path.join(folder, "authority.pem") };
  if (existsSync(files.key) && !process.argv.includes("--replace")) {
    console.log(`${files.key} is already there. To make a new one in its place: npx tsx scripts/make-c2pa-cert.ts --replace`);
    return;
  }
  const made = await makeSigningCertificate("Prosophic (development)", { days: 730 });
  await mkdir(folder, { recursive: true });
  await writeFile(files.chain, made.chain);
  await writeFile(files.key, made.key, { mode: 0o600 });
  await writeFile(files.authority, made.authority);
  console.log("Made a development signing certificate, good for two years:");
  for (const file of Object.values(files)) console.log(`  ${path.relative(process.cwd(), file)}`);
  console.log("\nIn .env:\n  C2PA_SIGN_CERT=.c2pa/sign-cert.pem\n  C2PA_SIGN_KEY=.c2pa/sign-key.pem");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
