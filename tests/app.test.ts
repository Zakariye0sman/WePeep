// Prosophic as an installed app: what the manifest promises a phone is really there, a link shared from another app
// becomes the story a post is about, the offline page needs nothing it cannot have offline, and the Android link file
// says nothing until there is an Android app.
// And its own look: the page is told before it is drawn whether it is the installed app, and the tabs, the top bar's
// back arrow and its title follow from where the person is.
import { readFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import manifest from "@/app/manifest";
import { APP_BOOT, APP_TABS, SHARE_PARAMS, appTabFor, appTitle, assetLinks, isAppOnly, isAppRoot, phoneAddress, sharedStory } from "@/lib/app";
import { THEME_BOOT, THEME_KEY } from "@/lib/site";

const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv;

describe("the manifest", () => {
  const app = manifest();

  it("makes the site installable: a name, its own window, a start page, and icons that exist at the sizes it says", async () => {
    expect([app.name, app.display, app.start_url, app.scope]).toEqual(["Prosophic", "standalone", "/capture", "/"]);   // (it opens on the camera)
    const icons = app.icons ?? [];
    expect(icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(icons.some((icon) => icon.purpose === "maskable")).toBe(true);
    for (const icon of icons) {
      const { width, height, format } = await sharp(path.join(process.cwd(), "public", icon.src)).metadata();
      expect(`${width}x${height}`, icon.src).toBe(icon.sizes);
      expect(format, icon.src).toBe("png");
    }
  });

  it("comes with the logo cut out for the pages (see-through around it) and solid for a phone's home screen", async () => {
    const at = (...parts: string[]) => path.join(process.cwd(), ...parts);
    const [small, large, tab, home] = await Promise.all([at("public", "logo.png"), at("public", "logo-512.png"), at("src", "app", "icon.png"), at("src", "app", "apple-icon.png")].map((file) => sharp(file).metadata()));
    expect([small.width, small.hasAlpha, large.width, large.hasAlpha, tab.hasAlpha]).toEqual([192, true, 512, true, true]);
    expect([home.width, home.height, home.hasAlpha]).toEqual([180, 180, false]);
    // the corner of the cut-out logo really is see-through, and its stem really is not
    const { data, info } = await sharp(at("public", "logo-512.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    expect(alpha(2, 2)).toBe(0);
    expect(alpha(Math.round(info.width / 2), info.height - 40)).toBe(255);
  });

  it("takes the site's green from the logo: buttons are the logo's own colour, and green text can still be read", async () => {
    // the logo's colour: the one almost all of its solid pixels have
    const { data } = await sharp(path.join(process.cwd(), "public", "logo-512.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const counts = new Map<string, number>();
    for (let at = 0; at < data.length; at += 4) {
      if (data[at + 3] !== 255) continue;
      const colour = `#${[data[at], data[at + 1], data[at + 2]].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
      counts.set(colour, (counts.get(colour) ?? 0) + 1);
    }
    const logoGreen = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];

    const css = await readFile(path.join(process.cwd(), "src", "app", "globals.css"), "utf8");
    const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--([a-z-]+): (#[0-9a-f]{6});/g)].map((found) => [found[1], found[2]]));
    const cream = tokens(/^:root \{([\s\S]*?)^\}/m.exec(css)![1]);
    const dark = tokens(/^:root\[data-theme="dark"\] \{([\s\S]*?)^\}/m.exec(css)![1]);
    expect([cream.brand, dark.brand]).toEqual([logoGreen, logoGreen]);
    const offline = await readFile(path.join(process.cwd(), "public", "offline.html"), "utf8");
    expect([...offline.matchAll(/--brand: (#[0-9a-f]{6});/g)].map((found) => found[1])).toEqual([logoGreen, logoGreen]);

    // (how readable one colour is on another: the standard's contrast ratio, where 4.5 is the least for text)
    const light = (hex: string) => {
      const channel = (at: number) => {
        const value = parseInt(hex.slice(at, at + 2), 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
    };
    const contrast = (one: string, other: string) => (Math.max(light(one), light(other)) + 0.05) / (Math.min(light(one), light(other)) + 0.05);
    for (const [name, look] of [["cream", cream], ["dark", dark]] as const) {
      expect(contrast(look["on-brand"], look.brand), `${name}: a button's words`).toBeGreaterThanOrEqual(4.5);
      for (const surface of ["paper", "surface", "raised"]) expect(contrast(look["brand-ink"], look[surface]), `${name}: green text on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("has, as the icon of the site and of the app, the logo inside a white rounded square", async () => {
    // what a picture is at a few points: clear at its very corner, white just inside, the logo's green in the middle
    const read = async (picture: Buffer | string) => {
      const { data: pixels, info } = await sharp(picture).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const at = (x: number, y: number) => {
        const from = (Math.round(y) * info.width + Math.round(x)) * 4;
        return { red: pixels[from], green: pixels[from + 1], blue: pixels[from + 2], solid: pixels[from + 3] };
      };
      let greens = 0;
      for (let from = 0; from < pixels.length; from += 4) if (pixels[from + 3] === 255 && pixels[from + 1] > 100 && pixels[from] < 90 && pixels[from + 2] < 130) greens += 1;
      return { size: info.width, corner: at(0, 0), edge: at(info.width / 2, Math.max(1, info.width * 0.04)), greens: greens / (info.width * info.height) };
    };
    const white = (pixel: { red: number; green: number; blue: number; solid: number }) => pixel.solid === 255 && pixel.red > 245 && pixel.green > 245 && pixel.blue > 245;

    // the browser tab: favicon.ico at the sizes a tab and a bookmark use, and the larger icon.png
    const favicon = await readFile(path.join(process.cwd(), "src", "app", "favicon.ico"));
    expect([favicon.readUInt16LE(0), favicon.readUInt16LE(2), favicon.readUInt16LE(4)]).toEqual([0, 1, 3]);
    const inside = [0, 1, 2].map((index) => {
      const entry = 6 + 16 * index;
      return { size: favicon.readUInt8(entry), bytes: favicon.subarray(favicon.readUInt32LE(entry + 12), favicon.readUInt32LE(entry + 12) + favicon.readUInt32LE(entry + 8)) };
    });
    expect(inside.map((picture) => picture.size)).toEqual([16, 32, 48]);
    const rounded: [string, Buffer | string][] = [
      ...inside.map((picture): [string, Buffer] => [`favicon ${picture.size}`, Buffer.from(picture.bytes)]),
      ["icon.png", path.join(process.cwd(), "src", "app", "icon.png")],
      ["icon-192", path.join(process.cwd(), "public", "icons", "icon-192.png")],
      ["icon-512", path.join(process.cwd(), "public", "icons", "icon-512.png")],
    ];
    for (const [name, picture] of rounded) {
      const seen = await read(picture);
      expect(seen.corner.solid, `${name}: clear outside its rounded corner`).toBeLessThan(40);
      expect(white(seen.edge), `${name}: white inside`).toBe(true);
      expect(seen.greens, `${name}: the logo is there`).toBeGreaterThan(0.06);
    }
    // where the device cuts the shape itself (an iPhone, Android's "maskable"), white to the edges
    for (const file of [path.join("src", "app", "apple-icon.png"), path.join("public", "icons", "maskable-512.png")]) {
      const seen = await read(path.join(process.cwd(), file));
      expect(white(seen.corner), `${file}: white to its corner`).toBe(true);
      expect(seen.greens, `${file}: the logo is there`).toBeGreaterThan(0.04);
    }
  });

  it("has shortcuts to pages of this site, and takes a shared link into a new post", () => {
    expect((app.shortcuts ?? []).map((shortcut) => shortcut.url)).toEqual(["/capture", "/news", "/local", "/messages"]);
    expect(app.share_target).toMatchObject({ action: "/new", method: "GET", params: { title: "title", text: "text", url: "link" } });
    expect(SHARE_PARAMS.url).toBe("link");   // (the composer reads the address from `link`)
  });
});

describe("a story shared into a new post", () => {
  it("is the link and its title, as the News page sends them", () => {
    expect(sharedStory({ link: "https://gazette.example/bridge", title: "Bridge closed" })).toEqual({ url: "https://gazette.example/bridge", title: "Bridge closed" });
    expect(sharedStory({ link: "https://gazette.example/bridge" })).toEqual({ url: "https://gazette.example/bridge", title: "https://gazette.example/bridge" });
  });

  it("is found in the shared text when another app puts the address there", () => {
    expect(sharedStory({ text: "Bridge closed until spring https://gazette.example/bridge." })).toEqual({ url: "https://gazette.example/bridge", title: "Bridge closed until spring" });
    expect(sharedStory({ title: "Bridge closed", text: "Read this: https://gazette.example/bridge?id=4" })).toEqual({ url: "https://gazette.example/bridge?id=4", title: "Bridge closed" });
  });

  it("is nothing without a web address, and never anything but one", () => {
    for (const sent of [{}, { title: "Just words" }, { text: "no address here" }, { link: "javascript:alert(1)" }, { link: "ftp://files.example/a" }, { link: `https://long.example/${"a".repeat(2100)}` }]) {
      expect(sharedStory(sent), JSON.stringify(sent).slice(0, 60)).toBeNull();
    }
    expect(sharedStory({ link: "https://ok.example/a", title: "t".repeat(500) })?.title).toHaveLength(200);
  });
});

describe("the offline page", () => {
  it("needs no other file to be shown: nothing it displays is fetched from anywhere", async () => {
    const page = await readFile(path.join(process.cwd(), "public", "offline.html"), "utf8");
    expect(page).toContain("You're offline");
    expect(page).not.toMatch(/<link\b|<script[^>]*\bsrc=|url\(|@import|https?:\/\//i);
    // its one picture, the logo, is inside the file itself
    const pictures = [...page.matchAll(/<img\b[^>]*\bsrc="([^"]{0,30})/g)].map((found) => found[1]);
    expect(pictures).toHaveLength(1);
    expect(pictures[0].startsWith("data:image/png;base64,")).toBe(true);
  });

  it("is the only thing the service worker keeps", async () => {
    const worker = await readFile(path.join(process.cwd(), "public", "sw.js"), "utf8");
    const code = worker.replace(/^\s*\/\/.*$/gm, "");   // (without its comments)
    expect(code.match(/cache\.(add|addAll|put)\(/g)).toEqual(["cache.add("]);
    expect(code).toContain('new Request(OFFLINE_PAGE');
    expect(code).toContain('event.request.mode !== "navigate"');
  });
});

describe("the website leads to the app", () => {
  it("says \"Get the app\" once on a page: in the website's bar, at every width, and not in the app", async () => {
    const at = (...parts: string[]) => readFile(path.join(process.cwd(), "src", ...parts), "utf8");
    const bar = await at("components", "site-header.tsx");
    const button = /<Link href="\/app" data-get-app className="([^"]*)">/.exec(bar)?.[1] ?? "";
    expect(button).toContain("app:hidden");                    // (the app does not lead to itself)
    expect(button.split(" ")).not.toContain("hidden");         // there on a phone's screen as on a wide one
    expect(button).not.toMatch(/md:|sm:/);
    // the line that used to say it across the top, and the link at the foot of the page, are gone
    const layout = await at("app", "layout.tsx");
    expect(layout).not.toMatch(/AppBanner|href="\/app"/);
    expect(APP_BOOT).not.toMatch(/banner/i);
  });

  it("says each thing once on Home: no Local tab beside the menu's, nothing of the closed Debate section, and no line explaining the tabs", async () => {
    const home = await readFile(path.join(process.cwd(), "src", "app", "page.tsx"), "utf8");
    expect(home).toContain('const HOME_TABS = ["breaking", "corroborated", "following"] as const;');
    expect(home).toMatch(/if \(asked === "local"\) redirect\("\/local"\);/);   // (an old link still arrives)
    expect(home).not.toMatch(/debate/i);
    expect(home).not.toMatch(/How ranking works|href="\/app"/);
  });

  it("gives a computer a code to scan only for an address a phone can open and install from", () => {
    expect(phoneAddress("https://prosophic.com")).toBe("https://prosophic.com/app");
    expect(phoneAddress("https://www.prosophic.com/some/page?x=1")).toBe("https://www.prosophic.com/app");
    for (const unusable of ["http://localhost:3000", "https://localhost", "http://prosophic.com", "https://127.0.0.1:3000", "https://my-pc.local", "not an address", "", null, undefined]) {
      expect(phoneAddress(unusable), String(unusable)).toBeNull();
    }
  });
});

describe("the website is for looking around", () => {
  it("keeps what is for acting in the app: signing in, reporting, messages, settings; and leaves what is for reading open", () => {
    for (const acting of ["/signin", "/signin/check-email", "/welcome", "/welcome/place", "/new", "/capture", "/messages", "/messages/abc", "/messages/new", "/notifications", "/settings", "/outbox", "/feedback", "/feedback/inbox", "/moderation", "/you", "/post/abc123/edit"]) {
      expect(isAppOnly(acting), acting).toBe(true);
    }
    for (const reading of ["/", "/clips", "/news", "/local", "/local/quarry-lane", "/post/abc123", "/u/someone", "/search", "/app", "/how-it-works", "/rules", "/flags", "/terms", "/privacy", "/cookies", "/newsletter", "/youth", "/signing"]) {
      expect(isAppOnly(reading), reading).toBe(false);
    }
  });

  it("wraps every page in the gate, and hides what acts on the pages anyone may read", async () => {
    const at = (...parts: string[]) => readFile(path.join(process.cwd(), "src", ...parts), "utf8");
    expect(await at("app", "layout.tsx")).toContain("<AppOnlyGate>{children}</AppOnlyGate>");
    expect(await at("app", "globals.css")).toContain("html:not([data-app]) [data-acts] { display: none !important; }");
    // every form that runs a server function, and the forms and rows written out by hand on pages anyone may read
    expect(await at("components", "action-form.tsx")).toMatch(/<form ref=\{form\} action=\{run\} className=\{className\} data-acts>/);
    for (const [file, mark] of [
      [["components", "follow-button.tsx"], "<form action={followAction} data-acts>"],
      [["components", "claim-panel.tsx"], '<form action={helpfulAction} className="mt-2" data-acts>'],
      [["app", "post", "[id]", "page.tsx"], 'border-y border-rule py-3" data-acts>'],
      [["app", "local", "[place]", "page.tsx"], "<form action={setHomePlaceAction} data-acts>"],
    ] as const) {
      expect(await at(...file), file.join("/")).toContain(mark);
    }
  });

  it("has no way in, and nothing to do, in the website's bar: those are the app's", async () => {
    const bar = await readFile(path.join(process.cwd(), "src", "components", "site-header.tsx"), "utf8");
    // "Sign in", notifications and messages are there for the app only
    expect(bar).toMatch(/href="\/signin" className="[^"]*\bhidden\b[^"]*app:inline-flex/);
    expect(bar).toMatch(/href="\/notifications" className="[^"]*\bhidden\b[^"]*app:flex/);
    expect(bar).toMatch(/href="\/messages" className="[^"]*\bhidden\b[^"]*app:flex/);
    // the website's own Report button and account menu are gone
    expect(bar).not.toMatch(/aria-label="Report"|aria-label="Your account"|signOut/);
  });

  it("offers a report to write on the offline page only in the app", async () => {
    const page = await readFile(path.join(process.cwd(), "public", "offline.html"), "utf8");
    expect(page).toMatch(/if \(window\.indexedDB && inApp\) \{\s*\$\("write"\)\.hidden = false;/);
  });
});

describe("the link between this site and an Android app", () => {
  it("says nothing until there is an app, or when its details are not real ones", () => {
    const fingerprint = Array.from({ length: 32 }, (_, index) => index.toString(16).padStart(2, "0")).join(":");
    expect(assetLinks(env({}))).toEqual([]);
    expect(assetLinks(env({ ANDROID_APP_PACKAGE: "com.prosophic.app" }))).toEqual([]);
    expect(assetLinks(env({ ANDROID_APP_PACKAGE: "not a package", ANDROID_APP_SHA256: fingerprint }))).toEqual([]);
    expect(assetLinks(env({ ANDROID_APP_PACKAGE: "com.prosophic.app", ANDROID_APP_SHA256: "AA:BB" }))).toEqual([]);
    expect(assetLinks(env({ ANDROID_APP_PACKAGE: "com.prosophic.app", ANDROID_APP_SHA256: `${fingerprint}, nonsense` }))).toEqual([
      { relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "com.prosophic.app", sha256_cert_fingerprints: [fingerprint.toUpperCase()] } },
    ]);
  });
});

describe("the scripts that run before the page is drawn", () => {
  /** Runs one as the browser would, with stand-ins for what it reads; gives back what it set on <html>. */
  function run(script: string, has: { stored?: Record<string, string>; standalone?: boolean; displayMode?: string } = {}): Record<string, string> {
    const dataset: Record<string, string> = {};
    const fakes = {
      document: { documentElement: { dataset } },
      localStorage: { getItem: (key: string) => has.stored?.[key] ?? null },
      navigator: { standalone: has.standalone },
      window: { matchMedia: (query: string) => ({ matches: query === `(display-mode: ${has.displayMode})` }) },
    };
    new Function(...Object.keys(fakes), script)(...Object.values(fakes));
    return dataset;
  }

  it("mark the page as the installed app when it is one, however the device says so, and never in a browser tab", () => {
    expect(run(APP_BOOT)).toEqual({});
    expect(run(APP_BOOT, { displayMode: "browser" })).toEqual({});
    expect(run(APP_BOOT, { displayMode: "standalone" })).toEqual({ app: "1" });
    expect(run(APP_BOOT, { displayMode: "window-controls-overlay" })).toEqual({ app: "1" });
    expect(run(APP_BOOT, { standalone: true })).toEqual({ app: "1" });   // an iPhone's home screen
  });

  it("call for no introduction: the app opens straight on its first screen, the first time and every time", async () => {
    // (there was one, five screens long; the owner took it out)
    expect(run(APP_BOOT, { standalone: true })).toEqual({ app: "1" });
    expect(run(APP_BOOT, { standalone: true, stored: { "prosophic.intro": "seen" } })).toEqual({ app: "1" });
    const layout = await readFile(path.join(process.cwd(), "src", "app", "layout.tsx"), "utf8");
    expect(layout).not.toMatch(/AppIntro|app-intro/);
    expect(APP_BOOT).not.toContain("intro");
  });

  it("apply the look someone chose, and nothing else", () => {
    expect(run(THEME_BOOT, { stored: { [THEME_KEY]: "dark" } })).toEqual({ theme: "dark" });
    expect(run(THEME_BOOT, { stored: { [THEME_KEY]: "light" } })).toEqual({ theme: "light" });
    expect(run(THEME_BOOT, { stored: { [THEME_KEY]: "purple" } })).toEqual({});
    expect(run(THEME_BOOT)).toEqual({});
    expect(run(THEME_BOOT + APP_BOOT, { stored: { [THEME_KEY]: "dark" }, standalone: true })).toEqual({ theme: "dark", app: "1" });   // as the page runs them
  });

  it("come from files the server can read: one exported from a browser-only file reaches the page as broken code", async () => {
    // (that happened: the look's script came from the button's own "use client" file, never ran, and the chosen
    // look was forgotten at every page load)
    const layout = await readFile(path.join(process.cwd(), "src", "app", "layout.tsx"), "utf8");
    const inline = /__html:\s*([A-Z_+\s]+)\}\}/.exec(layout)?.[1].split("+").map((name) => name.trim()) ?? [];
    expect(inline).toEqual(["THEME_BOOT", "APP_BOOT"]);
    for (const name of inline) {
      const from = layout.split("\n").find((line) => line.startsWith("import {") && line.split(/[{},\s]+/).includes(name))?.match(/from "@\/([^"]+)"/)?.[1];
      expect(from, name).toBeDefined();
      // (a file's first line marks it for the browser only; .ts files hold values, .tsx components)
      const source = await readFile(path.join(process.cwd(), "src", `${from}.ts`), "utf8").catch(() => readFile(path.join(process.cwd(), "src", `${from}.tsx`), "utf8"));
      expect(/^\s*["']use client["']/m.test(source), `${name} is exported from a browser-only file`).toBe(false);
    }
  });
});

describe("the app's tabs and top bar", () => {
  it("light the tab a screen belongs to, and none for a screen that belongs to none", () => {
    expect(APP_TABS.map((tab) => tab.href)).toEqual(["/", "/news", "/capture", "/clips", "/local"]);   // (the round one is the camera; Clips is where Debate was)
    expect([appTabFor("/"), appTabFor("/clips"), appTabFor("/news"), appTabFor("/capture"), appTabFor("/local"), appTabFor("/local/ashby-vale")]).toEqual(["/", "/clips", "/news", "/capture", "/local", "/local"]);
    for (const path of ["/post/abc", "/u/someone", "/messages", "/you", "/new", "/newsroom", "/locals", "/debate"]) expect(appTabFor(path), path).toBeNull();
  });

  it("show the logo on the main screens and a back arrow on every other", () => {
    for (const path of ["/", "/clips", "/news", "/local"]) expect(isAppRoot(path), path).toBe(true);
    for (const path of ["/new", "/local/ashby-vale", "/post/abc", "/messages", "/you", "/search", "/debate"]) expect(isAppRoot(path), path).toBe(false);
  });

  it("name the screen: its own name for the main ones, the page's title for the rest, and nothing on Home", () => {
    expect([appTitle("/clips"), appTitle("/messages"), appTitle("/you"), appTitle("/settings")]).toEqual(["Clips", "Messages", "You", "Settings"]);
    expect(appTitle("/clips", "Something else - Prosophic")).toBe("Clips");
    expect(appTitle("/news", "News - Prosophic")).toBe("");   // (the News page says its own name, large: "News Articles")
    expect(appTitle("/post/abc", "Footbridge closed - Prosophic")).toBe("Footbridge closed");
    expect(appTitle("/u/someone", "someone - Prosophic")).toBe("someone");
    // Home shows the logo alone, and the app's own name is never used as a screen's name
    expect(appTitle("/")).toBe("");
    expect(appTitle("/", "Prosophic")).toBe("");
    expect(appTitle("/post/abc")).toBe("");          // (until the page has said what it is)
    expect(appTitle("/flags", "Prosophic")).toBe("");
  });
});
