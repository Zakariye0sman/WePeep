// A file that holds a server action (code the page asks the server to run: signing out, saving a form) must not pass
// another file's export through itself. When the top bar's file did that once, with the logo, the bundler left the
// bar's own action out of its list of the ones it knows, and "Sign out" failed for everyone with "Failed to find
// Server Action". Nothing warns of it when the code is written, so this looks at the files themselves.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

async function sourceFiles(folder: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "generated") found.push(...(await sourceFiles(full)));
    } else if (/\.tsx?$/.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}

describe("files that hold server actions", () => {
  it("export only what is written in them, never something passed on from another file", async () => {
    const root = path.join(process.cwd(), "src");
    const holding: string[] = [];
    const passingOn: string[] = [];
    for (const file of await sourceFiles(root)) {
      const text = await readFile(file, "utf8");
      if (!/^\s*["']use server["'];?\s*$/m.test(text)) continue;
      holding.push(path.relative(root, file).replace(/\\/g, "/"));
      // `export { name };`, `export { name } from "..."`, `export * from "..."`
      if (/^export\s*(\*|\{[^}]*\})/m.test(text)) passingOn.push(path.relative(root, file).replace(/\\/g, "/"));
    }
    expect(holding).toContain("app/you/page.tsx");   // (the check really is looking at the files it should: signing out is here)
    expect(holding.length).toBeGreaterThan(3);
    expect(passingOn).toEqual([]);
  });
});
