// The admin portal: a program of its own, for the person who runs Prosophic, to see what is on the site and to
// moderate it, on this computer only. It is not part of the website or the app: nothing on either links to it,
// prosophic.com cannot reach it (it answers only at 127.0.0.1, on a port of its own), and it runs only while its window
// is open.
//
//   npm run admin              starts it, and prints the link to open it with
//   npm run admin -- --open    starts it and opens it in the browser (scripts/admin-windows.cmd does this)
//
// It works on the live site's database and uploads (.env.production.local, then .env), so what is done in it is done
// on the live site. README.md, "The admin portal", says what it shows and does.
import { config } from "dotenv";

// (the first file to give a setting wins; a setting already given to the program wins over both)
config({ path: [".env.production.local", ".env"], quiet: true });

async function main() {
  const { startPortal } = await import("./server");
  await startPortal();
}

void main();
