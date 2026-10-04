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
import { APP_BOOT, APP_TABS, INTRO_KEY, SHARE_PARAMS, appTabFor, appTitle, assetLinks, isAppRoot, sharedStory } from "@/lib/app";
import { THEME_BOOT, THEME_KEY } from "@/lib/site";

const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv;

describe("the manifest", () => {
  const app = manifest();

  it("makes the site installable: a name, its own window, a start page, and icons that exist at the sizes it says", async () => {
    expect([app.name, app.display, app.start_url, app.scope]).toEqual(["Prosophic", "standalone", "/", "/"]);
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

  it("has a favicon made from the logo, at the sizes a browser tab and a bookmark use", async () => {
    const favicon = await readFile(path.join(process.cwd(), "src", "app", "favicon.ico"));
    expect([favicon.readUInt16LE(0), favicon.readUInt16LE(2), favicon.readUInt16LE(4)]).toEqual([0, 1, 3]);
    const pictures = [0, 1, 2].map((index) => {
      const entry = 6 + 16 * index;
      return { size: favicon.readUInt8(entry), bytes: favicon.subarray(favicon.readUInt32LE(entry + 12), favicon.readUInt32LE(entry + 12) + favicon.readUInt32LE(entry + 8)) };
    });
    expect(pictures.map((picture) => picture.size)).toEqual([16, 32, 48]);
    for (const picture of pictures) {
      const { data: pixels, info } = await sharp(picture.bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect([info.width, info.height]).toEqual([picture.size, picture.size]);
      // the logo's green, see-through around it
      expect(pixels[3], `${picture.size}: its corner`).toBe(0);
      const solid = [...Array(info.width * info.height).keys()].filter((at) => pixels[at * 4 + 3] === 255);
      expect(solid.length, `${picture.size}: the mark`).toBeGreaterThan(picture.size * 2);
      const [red, green, blue] = [pixels[solid[0] * 4], pixels[solid[0] * 4 + 1], pixels[solid[0] * 4 + 2]];
      expect(green > 100 && red < 40 && blue < 110, `${picture.size}: rgb(${red},${green},${blue})`).toBe(true);
    }
  });

  it("has shortcuts to pages of this site, and takes a shared link into a new post", () => {
    expect((app.shortcuts ?? []).map((shortcut) => shortcut.url)).toEqual(["/new", "/news", "/local", "/messages"]);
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
    const seen = { stored: { [INTRO_KEY]: "seen" } };
    expect(run(APP_BOOT, seen)).toEqual({});
    expect(run(APP_BOOT, { ...seen, displayMode: "browser" })).toEqual({});
    expect(run(APP_BOOT, { ...seen, displayMode: "standalone" })).toEqual({ app: "1" });
    expect(run(APP_BOOT, { ...seen, displayMode: "window-controls-overlay" })).toEqual({ app: "1" });
    expect(run(APP_BOOT, { ...seen, standalone: true })).toEqual({ app: "1" });   // an iPhone's home screen
  });

  it("call for the introduction the first time the app is opened on a device, and never in a browser tab", () => {
    expect(run(APP_BOOT, { standalone: true })).toEqual({ app: "1", intro: "1" });
    expect(run(APP_BOOT, { displayMode: "standalone" })).toEqual({ app: "1", intro: "1" });
    expect(run(APP_BOOT, { displayMode: "standalone", stored: { [INTRO_KEY]: "seen" } })).toEqual({ app: "1" });
    expect(run(APP_BOOT)).toEqual({});
    expect(run(APP_BOOT, { displayMode: "browser" })).toEqual({});
  });

  it("apply the look someone chose, and nothing else", () => {
    expect(run(THEME_BOOT, { stored: { [THEME_KEY]: "dark" } })).toEqual({ theme: "dark" });
    expect(run(THEME_BOOT, { stored: { [THEME_KEY]: "light" } })).toEqual({ theme: "light" });
    expect(run(THEME_BOOT, { stored: { [THEME_KEY]: "purple" } })).toEqual({});
    expect(run(THEME_BOOT)).toEqual({});
    expect(run(THEME_BOOT + APP_BOOT, { stored: { [THEME_KEY]: "dark", [INTRO_KEY]: "seen" }, standalone: true })).toEqual({ theme: "dark", app: "1" });   // as the page runs them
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
    expect(APP_TABS.map((tab) => tab.href)).toEqual(["/", "/news", "/new", "/debate", "/local"]);
    expect([appTabFor("/"), appTabFor("/news"), appTabFor("/new"), appTabFor("/debate"), appTabFor("/local"), appTabFor("/local/ashby-vale")]).toEqual(["/", "/news", "/new", "/debate", "/local", "/local"]);
    for (const path of ["/post/abc", "/u/someone", "/messages", "/you", "/newsroom", "/locals"]) expect(appTabFor(path), path).toBeNull();
  });

  it("show the logo on the main screens and a back arrow on every other", () => {
    for (const path of ["/", "/news", "/debate", "/local"]) expect(isAppRoot(path), path).toBe(true);
    for (const path of ["/new", "/local/ashby-vale", "/post/abc", "/messages", "/you", "/search"]) expect(isAppRoot(path), path).toBe(false);
  });

  it("name the screen: its own name for the main ones, the page's title for the rest, and nothing on Home", () => {
    expect([appTitle("/news"), appTitle("/messages"), appTitle("/you"), appTitle("/settings")]).toEqual(["News", "Messages", "You", "Settings"]);
    expect(appTitle("/news", "Something else - Prosophic")).toBe("News");
    expect(appTitle("/post/abc", "Footbridge closed - Prosophic")).toBe("Footbridge closed");
    expect(appTitle("/u/someone", "someone - Prosophic")).toBe("someone");
    // Home shows the logo alone, and the app's own name is never used as a screen's name
    expect(appTitle("/")).toBe("");
    expect(appTitle("/", "Prosophic")).toBe("");
    expect(appTitle("/post/abc")).toBe("");          // (until the page has said what it is)
    expect(appTitle("/flags", "Prosophic")).toBe("");
  });
});
