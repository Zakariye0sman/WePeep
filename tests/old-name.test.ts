// The app's earlier name is nowhere in the app (the owner, 7 November 2026: "make sure that prosophic isnt on the app at
// all"): not in what it shows, what it sends, or what it keeps on a phone. It is left only where the site still is (its
// address, prosophic.com, and its email, until the app has an address of its own), in the name of the database on a
// developer's own computer, and as a username nobody may take.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/** Where it may still be. */
const ALLOWED = [/prosophic\.com/i, /\/prosophic_dev"/, /"prosophic", "wepeop"/];

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (name === "generated") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* files(full);
    else if (/\.(tsx?|m?js|css|html|json|svg|txt)$/.test(name)) yield full;
  }
}

describe("the app's earlier name", () => {
  it("is nowhere in the app but where the site still is, a developer's database and a username nobody may take", () => {
    const found: string[] = [];
    for (const top of ["src", "public"]) {
      for (const file of files(path.join(process.cwd(), top))) {
        readFileSync(file, "utf8")
          .split("\n")
          .forEach((line, at) => {
            if (/prosophic/i.test(line) && !ALLOWED.some((allowed) => allowed.test(line))) found.push(`${path.relative(process.cwd(), file)}:${at + 1}: ${line.trim().slice(0, 120)}`);
          });
      }
    }
    expect(found).toEqual([]);
  });
});
