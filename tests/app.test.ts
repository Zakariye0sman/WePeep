// WePeep as an installed app: what the manifest promises a phone is really there, a link shared from another app
// becomes the story a post is about, the offline page needs nothing it cannot have offline, and the Android link file
// says nothing until there is an Android app.
// And its own look: the page is told before it is drawn whether it is the installed app (and whether it has just been
// opened, for the opening), and the tabs, the top bar's back arrow and its title follow from where the person is. And
// its logo and name: the green "We" of the owner's icon, on their cream, and the name, the logo's "We" and the rest typed.
import { readFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import manifest from "@/app/manifest";
import { APP_BACKGROUND, APP_BOOT, APP_NAME,APP_TABS, OPENING_KEY, SHARE_PARAMS, appTabFor, appTitle, assetLinks, barTitle, isAppOnly, isAppRoot, phoneAddress, sharedStory } from "@/lib/site/app";
import { CHOOSABLE_TOPICS, DEFAULT_TOPIC, TOPICS, topicsInOrder } from "@/lib/news/topics";
import { LOCK_AFTER_MS, LOCK_BOOT, LOCK_KEY, SAVED_CACHE, SAVED_INDEX, THEME_BOOT, THEME_KEY, UNLOCKED_KEY } from "@/lib/site";

const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv;

describe("the manifest", () => {
  const app = manifest();

  it("makes the site installable: a name, its own window, a start page, and icons that exist at the sizes it says", async () => {
    expect([app.name, app.display, app.start_url, app.scope]).toEqual(["WePeep", "standalone", "/", "/"]);   // (it opens on Home; the camera is the icon in the middle)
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
    // the logo whole (the owner, 13 November 2026: Peeper beside the plain green name): see-through at its corners, solid
    // in Peeper's bar and in the name, and one green with nothing else but the shine in Peeper's eyes: no outline
    const { data, info } = await sharp(at("public", "logo-512.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(Math.round(y) * info.width + Math.round(x)) * 4 + 3];
    expect(info.width).toBeGreaterThan(info.height * 4);
    for (const [x, y] of [[2, 2], [info.width - 3, 2], [2, info.height - 3], [info.width - 3, info.height - 3]]) expect(alpha(x, y), `corner ${x},${y}`).toBe(0);
    expect(alpha(info.width * 0.15, info.height * 0.6)).toBe(255);
    let inName = 0;
    for (let x = Math.round(info.width * 0.45); x < info.width; x += 2) for (let y = 0; y < info.height; y += 2) if (alpha(x, y) === 255) inName += 1;
    expect(inName).toBeGreaterThan(200);
    for (let at = 0; at < data.length; at += 4) {
      if (data[at + 3] < 200) continue;
      // (the green, the white of the shine, or the two blended at the shine's edge: never black, never another colour)
      const toWhite = (data[at] - 0x08) / (255 - 0x08);
      const between = toWhite >= -0.02 && Math.abs(data[at + 1] - (0x75 + toWhite * (255 - 0x75))) <= 8 && Math.abs(data[at + 2] - (0x3a + toWhite * (255 - 0x3a))) <= 8;
      expect(between, `the pixel ${at / 4}: ${data[at]},${data[at + 1]},${data[at + 2]}`).toBe(true);
    }
    // and the lighter green on the dark look (globals.css: --brand-ink there)
    const dark = await sharp(at("public", "logo-dark.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const solid = dark.data.findIndex((value, index) => index % 4 === 3 && value === 255);
    expect([dark.data[solid - 3], dark.data[solid - 2], dark.data[solid - 1]]).toEqual([0x5c, 0xd6, 0x9b]);
    // and the whole name the pages show (the owner's "WePeep", 12 November 2026): see-through around it, wide and low
    const name = await sharp(at("public", "wordmark.png")).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(name.info.width).toBeGreaterThan(name.info.height * 3);
    expect(name.data[3]).toBe(0);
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
    const plain = tokens(/^:root \{([\s\S]*?)^\}/m.exec(css)![1]);
    const dark = tokens(/^:root\[data-theme="dark"\] \{([\s\S]*?)^\}/m.exec(css)![1]);
    expect([plain.brand, dark.brand]).toEqual([logoGreen, logoGreen]);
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
    for (const [name, look] of [["light", plain], ["dark", dark]] as const) {
      expect(contrast(look["on-brand"], look.brand), `${name}: a button's words`).toBeGreaterThanOrEqual(4.5);
      for (const surface of ["paper", "surface", "raised"]) expect(contrast(look["brand-ink"], look[surface]), `${name}: green text on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
    // a post's label (components/posts/status-label.tsx): its words on its own tint in both looks, red Breaking on the
    // page, and the solid labels over a picture or a video
    for (const [name, look] of [["light", plain], ["dark", dark]] as const) {
      for (const label of ["verified", "unverified", "disputed", "false"]) expect(contrast(look[`${label}-ink`], look[`${label}-bg`]), `${name}: ${label}`).toBeGreaterThanOrEqual(4.5);
      for (const surface of ["paper", "surface", "raised"]) expect(contrast(look.breaking, look[surface]), `${name}: Breaking on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
    const solid = [...css.matchAll(/\.label-solid\.label-([a-z]+) \{ --badge-bg: (#[0-9a-f]{6}); --badge-ink: #fff; \}/g)];
    expect(solid.map((found) => found[1])).toEqual(["verified", "unverified", "disputed", "false", "opinion"]);
    for (const [, label, background] of solid) expect(contrast("#ffffff", background), `over a picture: ${label}`).toBeGreaterThanOrEqual(4.5);
  });

  it("has the owner's icon: the green \"We\" on their cream, in a rounded tile where it is shown as it is, square where the phone rounds it", async () => {
    // what a picture is at a few points: clear at its very corner, its colour just inside, the logo's green in the middle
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
    type Pixel = { red: number; green: number; blue: number; solid: number };
    const hex = (pixel: Pixel) => `#${[pixel.red, pixel.green, pixel.blue].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
    // (the screen the phone shows while the app opens is the app's own white)
    expect(manifest().background_color).toBe(APP_BACKGROUND);
    // the owner's cream (behind Peeper, the app's icon since 12 November 2026: scripts/make-icons.ts CREAM), in every tile
    const cream = (pixel: Pixel) => pixel.solid === 255 && hex(pixel) === "#faf8ee";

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
      expect(cream(seen.edge), `${name}: cream inside`).toBe(true);
      expect(seen.greens, `${name}: Peeper is there`).toBeGreaterThan(0.06);
    }
    // where the device cuts the shape itself (an iPhone, Android's "maskable"), the cream to the edges
    for (const file of [path.join("src", "app", "apple-icon.png"), path.join("public", "icons", "maskable-512.png")]) {
      const seen = await read(path.join(process.cwd(), file));
      expect(cream(seen.corner), `${file}: cream to its corner`).toBe(true);
      expect(seen.greens, `${file}: Peeper is there`).toBeGreaterThan(0.04);
    }
    // for a phone that draws its icons in its own colours (dark when it is dark): the logo's shape alone
    const shape = await read(path.join(process.cwd(), "public", "icons", "monochrome-512.png"));
    expect(shape.corner.solid, "monochrome: nothing around the shape").toBe(0);
    expect(manifest().icons?.map((icon) => icon.purpose)).toEqual(["any", "any", "maskable", "monochrome"]);
    // and the store apps' icons, light and dark (docs/decisions/app-plan.md)
    const dark = await read(path.join(process.cwd(), "assets", "app-icons", "dark-1024.png"));
    expect(hex(dark.corner)).toBe("#0f1110");
    expect(cream((await read(path.join(process.cwd(), "assets", "app-icons", "light-1024.png"))).corner)).toBe(true);
  });

  it("has shortcuts to pages of this site, and takes a shared link into a new post", () => {
    expect((app.shortcuts ?? []).map((shortcut) => shortcut.url)).toEqual(["/capture", "/clips", "/discover", "/inbox"]);
    expect(app.share_target).toMatchObject({ action: "/new", method: "GET", params: { title: "title", text: "text", url: "link" } });
    expect(SHARE_PARAMS.url).toBe("link");   // (the composer reads the address from `link`)
  });
});

describe("the name, WePeep in the owner's lettering", () => {
  const at = (...parts: string[]) => path.join(process.cwd(), ...parts);

  it("is the app's name, WePeep, shown as the owner's own lettering with the name said for those who cannot see it", async () => {
    // (the owner, 12 November 2026: "Change the name to WePeep", with the name logo and the app icon)
    expect(APP_NAME).toBe("WePeep");
    const logo = await readFile(at("src", "components", "shell", "logo.tsx"), "utf8");
    expect(logo).toContain('<span className={`wordmark ${className}`} role="img" aria-label={APP_NAME}>');
    expect(logo).toContain('src="/wordmark.png"');
    expect(logo).toContain('href="/logo.png"');
    expect(logo).toContain('href="/logo-dark.png"');
    expect(logo).toContain('src="/wordmark-dark.png"');
  });

  it("fades in under Peeper as the app opens, Peeper peeking up and blinking once, and is fetched only then", async () => {
    // (the owner, 12 November 2026: "Peeper's eyes pop up over the bar, blink once, and the WePeep name fades in")
    const opening = await readFile(at("src", "components", "shell", "app-opening.tsx"), "utf8");
    expect(opening).toContain('className="app-opening-name"');
    expect(opening).toContain("<Peeper");
    const css = await readFile(at("src", "app", "globals.css"), "utf8");
    expect(css).toMatch(/:root\[data-opening\] \.app-opening-name \{[^}]*background: url\(\/wordmark\.png\)/);
    expect(css).toContain(":root[data-opening] .app-opening-peeper .peeper-eyes { animation: peeper-peek");
    expect(css).toContain(":root[data-opening] .app-opening-peeper .peeper-lid { animation: opening-blink");
    expect(css).toContain("@keyframes opening-name { from { opacity: 0;");
  });

  it("stands at the very foot of the website, after everything else there", async () => {
    const layout = await readFile(at("src", "app", "layout.tsx"), "utf8");
    const footer = layout.slice(layout.indexOf("<footer"), layout.indexOf("</footer>"));
    expect(footer.trim().split("\n").slice(-3).join("\n")).toContain("<Wordmark ");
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
    // its one picture, Peeper, sleepy, is drawn inside the file itself (scripts/make-icons.ts puts it there)
    expect([...page.matchAll(/<img\b/g)]).toHaveLength(0);
    expect(page).toMatch(/<!-- logo --><svg class="peeper" width="132" height="52" viewBox="0 0 218 86" aria-hidden="true">.*<\/svg><!-- \/logo -->/);
  });

  it("is the only thing the service worker keeps; saved posts' copies, which the pages keep, it only reads", async () => {
    const worker = await readFile(path.join(process.cwd(), "public", "sw.js"), "utf8");
    const code = worker.replace(/^\s*\/\/.*$/gm, "");   // (without its comments)
    expect(code.match(/cache\.(add|addAll|put)\(/g)).toEqual(["cache.add("]);
    expect(code).toContain('new Request(OFFLINE_PAGE');
    expect(code).toContain('request.mode === "navigate"');
    expect(code).toContain(`const SAVED = ${JSON.stringify(SAVED_CACHE)};`);
    expect(code).toMatch(/name !== CACHE && name !== SAVED/);   // (a new version keeps them)
    const page = await readFile(path.join(process.cwd(), "public", "offline.html"), "utf8");
    expect(page).toContain(`caches.open(${JSON.stringify(SAVED_CACHE)})`);
    expect(page).toContain(`cache.match(${JSON.stringify(SAVED_INDEX)})`);
  });
});

describe("the website leads to the app", () => {
  it("says \"Get the app\" once on a page: in the website's bar, at every width, and not in the app", async () => {
    const at = (...parts: string[]) => readFile(path.join(process.cwd(), "src", ...parts), "utf8");
    const bar = await at("components", "shell", "site-header.tsx");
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
    expect(home).toContain('const HOME_TABS = ["following", "breaking"] as const;');   // (what is near is Discover's list)
    expect(home).toMatch(/if \(asked === "nearby"\) redirect\("\/discover"\);/);
    expect(home).toMatch(/if \(asked === "local"\) redirect\("\/discover"\);/);   // (an old link still arrives)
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
    for (const reading of ["/", "/clips", "/news", "/discover", "/discover/quarry-lane", "/post/abc123", "/u/someone", "/search", "/app", "/help", "/transparency", "/terms", "/privacy", "/cookies", "/newsletter", "/youth", "/signing"]) {
      expect(isAppOnly(reading), reading).toBe(false);
    }
  });

  it("wraps every page in the gate, and hides what acts on the pages anyone may read", async () => {
    const at = (...parts: string[]) => readFile(path.join(process.cwd(), "src", ...parts), "utf8");
    expect(await at("app", "layout.tsx")).toContain("<AppOnlyGate>{children}</AppOnlyGate>");
    expect(await at("app", "globals.css")).toContain("html:not([data-app]) [data-acts] { display: none !important; }");
    // every form that runs a server function, and the forms and rows written out by hand on pages anyone may read
    expect(await at("components", "shell", "action-form.tsx")).toMatch(/<form ref=\{form\} action=\{run\} className=\{className\} data-acts>/);
    for (const [file, mark] of [
      [["components", "people", "follow-button.tsx"], "<form action={followAction} onSubmit={offerUndo} data-acts>"],
      [["components", "people", "mute-button.tsx"], "<form action={muteAction} onSubmit={offerUndo} data-acts>"],
      [["components", "claims", "claim-panel.tsx"], '<form action={helpfulAction} className="mt-2" data-acts>'],
      // (a post's row: what acts is put away one by one; Share stays, on the website too)
      [["components", "posts", "like-button.tsx"], 'title={t("Likes are shown but never change where a post appears")} data-acts>'],
      [["app", "post", "[id]", "page.tsx"], 'href={`/new?replyTo=${post.id}`} className="action" aria-label={t("Reply")} title={t("Reply")} data-acts>'],
      [["app", "post", "[id]", "page.tsx"], '<details className="w-full" data-acts>'],
      [["app", "post", "[id]", "page.tsx"], '<div id="report" className="w-full max-w-md scroll-mt-24 rounded-2xl bg-surface p-3" data-acts>'],
      [["app", "post", "[id]", "page.tsx"], '<form action={aiMadeAction} data-acts>'],
      [["app", "post", "[id]", "page.tsx"], '<form action={sensitiveAction} data-acts>'],
      [["app", "discover", "[place]", "page.tsx"], "<form action={setHomePlaceAction} data-acts>"],
    ] as const) {
      expect(await at(...file), file.join("/")).toContain(mark);
    }
    // a post's menu (its "…" and the window it opens) is the app's: the website has Share alone
    expect(await at("components", "posts", "post-menu.tsx")).toMatch(/aria-label="More"[\s\S]*?data-acts\s*>/);
    expect(await at("components", "posts", "post-menu.tsx")).toMatch(/<dialog[\s\S]*?data-acts\s*>/);
  });

  it("has no way in, and nothing to do, in the website's bar: those are the app's", async () => {
    const bar = await readFile(path.join(process.cwd(), "src", "components", "shell", "site-header.tsx"), "utf8");
    // "Sign in" is there for the app only; since 22 October 2026 notifications and messages are in the Inbox, a tab,
    // and not in the bar at all
    expect(bar).toMatch(/href="\/signin" className="[^"]*\bhidden\b[^"]*app:inline-flex/);
    expect(bar).not.toMatch(/href="\/notifications"|href="\/messages"/);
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
  /**
   * Runs one as the browser would, with stand-ins for what it reads; gives back what it set on <html>. `visit`: what
   * the browser keeps for this one visit (sessionStorage), which the script may add to; null, a browser that refuses.
   * `lessMotion`: the device asks for less motion.
   */
  function run(script: string, has: { stored?: Record<string, string>; visit?: Record<string, string> | null; standalone?: boolean; displayMode?: string; lessMotion?: boolean } = {}): Record<string, string> {
    const dataset: Record<string, string> = {};
    const visit = has.visit === undefined ? {} : has.visit;
    const refused = () => {
      throw new Error("The browser keeps nothing for this site.");
    };
    const fakes = {
      document: { documentElement: { dataset } },
      localStorage: { getItem: (key: string) => has.stored?.[key] ?? null },
      sessionStorage: visit ? { getItem: (key: string) => visit[key] ?? null, setItem: (key: string, value: string) => void (visit[key] = value) } : { getItem: refused, setItem: refused },
      navigator: { standalone: has.standalone },
      window: { matchMedia: (query: string) => ({ matches: query === `(display-mode: ${has.displayMode})` || (query === "(prefers-reduced-motion: reduce)" && has.lessMotion === true) }) },
    };
    new Function(...Object.keys(fakes), script)(...Object.values(fakes));
    return dataset;
  }
  /** A visit in which the app has already been opened (and its opening shown). */
  const openedAlready = () => ({ [OPENING_KEY]: "1" });

  it("mark the page as the installed app when it is one, however the device says so, and never in a browser tab", () => {
    expect(run(APP_BOOT)).toEqual({});
    expect(run(APP_BOOT, { displayMode: "browser" })).toEqual({});
    expect(run(APP_BOOT, { displayMode: "standalone", visit: openedAlready() })).toEqual({ app: "1" });
    expect(run(APP_BOOT, { displayMode: "window-controls-overlay", visit: openedAlready() })).toEqual({ app: "1" });
    expect(run(APP_BOOT, { standalone: true, visit: openedAlready() })).toEqual({ app: "1" });   // an iPhone's home screen
  });

  it("show the app's name as it is opened, once until it is closed, and nothing to go through", async () => {
    // just opened: the opening, and that it has been shown is noted for the rest of the visit
    const visit: Record<string, string> = {};
    expect(run(APP_BOOT, { standalone: true, visit })).toEqual({ app: "1", opening: "1" });
    expect(visit).toEqual({ [OPENING_KEY]: "1" });
    // every page after that, until the app is closed: straight on
    expect(run(APP_BOOT, { standalone: true, visit })).toEqual({ app: "1" });
    expect(run(APP_BOOT, { displayMode: "standalone", visit })).toEqual({ app: "1" });
    // never in a browser tab, never to a device that asks for less motion, and not at every page in a browser that
    // keeps nothing for the visit
    expect(run(APP_BOOT, { displayMode: "browser" })).toEqual({});
    expect(run(APP_BOOT, { standalone: true, lessMotion: true })).toEqual({ app: "1" });
    expect(run(APP_BOOT, { standalone: true, visit: null })).toEqual({ app: "1" });
    // over in a moment: it is gone in under two and a half seconds, and takes no press to go
    const css = await readFile(path.join(process.cwd(), "src", "app", "globals.css"), "utf8");
    const away = /animation: opening-away ([\d.]+)s [a-z-]+ ([\d.]+)s/.exec(css);
    expect(away).not.toBeNull();
    expect(Number(away![1]) + Number(away![2])).toBeLessThan(2.5);
    expect(/@keyframes opening-away \{ to \{ opacity: 0; visibility: hidden; \} \}/.test(css)).toBe(true);
    // and on every page, so that it is there from the first moment (it shows nothing where it is not called for)
    const layout = await readFile(path.join(process.cwd(), "src", "app", "layout.tsx"), "utf8");
    expect(layout).toContain("<AppOpening />");
    expect(css).toContain(".app-opening { display: none; }");
    // (the introduction it once had, five screens to go through, stays out: the owner took it out)
    expect(layout).not.toMatch(/AppIntro|app-intro/);
    expect(APP_BOOT).not.toMatch(/\.intro\b/);
  });

  it("apply the look someone chose, and nothing else", () => {
    expect(run(THEME_BOOT, { stored: { [THEME_KEY]: "dark" } })).toEqual({ theme: "dark" });
    expect(run(THEME_BOOT, { stored: { [THEME_KEY]: "light" } })).toEqual({ theme: "light" });
    expect(run(THEME_BOOT, { stored: { [THEME_KEY]: "purple" } })).toEqual({});
    expect(run(THEME_BOOT)).toEqual({});
    expect(run(THEME_BOOT + APP_BOOT, { stored: { [THEME_KEY]: "dark" }, standalone: true, visit: openedAlready() })).toEqual({ theme: "dark", app: "1" });   // as the page runs them
  });

  it("lock the page before anything of it shows, with an app lock set and the app not unlocked lately in this visit", () => {
    const lock = { [LOCK_KEY]: JSON.stringify({ salt: "c2FsdA==", hash: "aGFzaA==" }) };
    expect(run(LOCK_BOOT)).toEqual({});
    expect(run(LOCK_BOOT, { stored: lock })).toEqual({ locked: "1" });
    expect(run(LOCK_BOOT, { stored: lock, visit: { [UNLOCKED_KEY]: String(Date.now() - 5_000) } })).toEqual({});
    expect(run(LOCK_BOOT, { stored: lock, visit: { [UNLOCKED_KEY]: String(Date.now() - LOCK_AFTER_MS - 5_000) } })).toEqual({ locked: "1" });
    // (a browser that keeps nothing for this visit: locked all the same)
    expect(run(LOCK_BOOT, { stored: lock, visit: null })).toEqual({ locked: "1" });
  });

  it("can run twice, as they do on every page (components/shell/boot-again.tsx): the second time adds nothing new", () => {
    const visit = {};
    expect(run(APP_BOOT, { standalone: true, visit })).toEqual({ app: "1", opening: "1" });
    expect(run(APP_BOOT, { standalone: true, visit })).toEqual({ app: "1" });
  });

  it("come from files the server can read: one exported from a browser-only file reaches the page as broken code", async () => {
    // (that happened: the look's script came from the button's own "use client" file, never ran, and the chosen
    // look was forgotten at every page load)
    const layout = await readFile(path.join(process.cwd(), "src", "app", "layout.tsx"), "utf8");
    expect(layout).toContain("__html: BOOT }}");
    const inline = /const BOOT =\s*([A-Z_+\s]+);/.exec(layout)?.[1].split("+").map((name) => name.trim()) ?? [];
    expect(inline).toEqual(["LOCK_BOOT", "THEME_BOOT", "TEXT_BOOT", "APP_BOOT"]);
    for (const name of inline) {
      const from = layout.split("\n").find((line) => line.startsWith("import {") && line.split(/[{},\s]+/).includes(name))?.match(/from "@\/([^"]+)"/)?.[1];
      expect(from, name).toBeDefined();
      // (a file's first line marks it for the browser only; .ts files hold values, .tsx components)
      const read = (file: string) => readFile(path.join(process.cwd(), "src", file), "utf8");
      const source = await read(`${from}.ts`).catch(() => read(`${from}.tsx`)).catch(() => read(`${from}/index.ts`));
      expect(/^\s*["']use client["']/m.test(source), `${name} is exported from a browser-only file`).toBe(false);
    }
  });
});

describe("the app's tabs and top bar", () => {
  it("light the tab a screen belongs to, and none for a screen that belongs to none", () => {
    // (22 October 2026, the owner: Discover where Clips was, the Inbox where News was, You at the lower right)
    expect(APP_TABS.map((tab) => tab.href)).toEqual(["/", "/discover", "/capture", "/inbox", "/you"]);   // (the one in the middle is the camera)
    expect([appTabFor("/"), appTabFor("/discover"), appTabFor("/discover/ashby-vale"), appTabFor("/capture"), appTabFor("/inbox"), appTabFor("/you")]).toEqual(["/", "/discover", "/discover", "/capture", "/inbox", "/you"]);
    // (what is opened from a tab lights it: clips from Home, messages and notifications from the Inbox, Settings from You)
    expect([appTabFor("/clips"), appTabFor("/messages"), appTabFor("/messages/abc"), appTabFor("/notifications"), appTabFor("/settings"), appTabFor("/saved")]).toEqual(["/", "/inbox", "/inbox", "/inbox", "/you", "/you"]);
    for (const path of ["/post/abc", "/u/someone", "/new", "/news", "/newsroom", "/locals", "/debate", "/search", "/inboxes"]) expect(appTabFor(path), path).toBeNull();
  });

  it("show the logo on the main screens and a back arrow on every other", () => {
    for (const path of ["/", "/discover", "/inbox", "/you"]) expect(isAppRoot(path), path).toBe(true);
    for (const path of ["/new", "/discover/ashby-vale", "/post/abc", "/messages", "/clips", "/news", "/search", "/debate"]) expect(isAppRoot(path), path).toBe(false);
  });

  it("name the screen: its own name for the main ones, the page's title for the rest, and nothing on Home", () => {
    expect([appTitle("/messages"), appTitle("/you"), appTitle("/settings")]).toEqual(["Messages", "You", "Settings"]);
    expect(appTitle("/messages", "Something else - WePeep")).toBe("Messages");
    // (the clips and the Inbox have bars of their own: the app's says nothing over them)
    expect([appTitle("/clips", "Clips - WePeep"), appTitle("/inbox", "Inbox - WePeep")]).toEqual(["", ""]);
    expect(appTitle("/post/abc", "Footbridge closed - WePeep")).toBe("");   // (a post says its own words, under the bar)
    expect(appTitle("/u/someone", "someone - WePeep")).toBe("someone");
    // Home shows the logo alone, and the app's own name is never used as a screen's name
    expect(appTitle("/")).toBe("");
    expect(appTitle("/", "WePeep")).toBe("");
    expect(appTitle("/post/abc")).toBe("");          // (until the page has said what it is)
    expect(appTitle("/flags", "WePeep")).toBe("");
  });

  it("say nothing in the bar that the page already says in its own large heading", () => {
    expect(barTitle("/messages", "Messages - WePeep", "Messages")).toBe("");
    expect(barTitle("/search", "Search - WePeep", "  Search ")).toBe("");
    expect(barTitle("/notifications", "Notifications - WePeep", "notifications")).toBe("");
    // a page whose heading is something else, or that shows none: the bar names it
    expect(barTitle("/u/someone", "@someone - WePeep", "Someone Else")).toBe("@someone");
    expect(barTitle("/settings", "Settings - WePeep", "")).toBe("Settings");
    expect(barTitle("/you", "You - WePeep", "")).toBe("You");
  });
});

describe("the News page's topics", () => {
  it("each have an emoji, and the front page is not one to choose", () => {
    for (const topic of TOPICS) expect(topic.emoji.length, topic.id).toBeGreaterThan(0);
    expect(new Set(TOPICS.map((topic) => topic.emoji)).size).toBe(TOPICS.length);
    expect(CHOOSABLE_TOPICS.map((topic) => topic.id)).not.toContain(DEFAULT_TOPIC);
    expect(CHOOSABLE_TOPICS.map((topic) => topic.id)).toEqual(expect.arrayContaining(["sports", "entertainment", "science"]));
  });

  it("come in the reader's order: the front page, then the ones they chose, then the rest as they were", () => {
    const ids = (chosen: string[]) => topicsInOrder(TOPICS, chosen).map((topic) => topic.id);
    expect(ids([])).toEqual(TOPICS.map((topic) => topic.id));
    expect(ids(["sports", "science"]).slice(0, 3)).toEqual(["top", "sports", "science"]);
    expect(ids(["sports", "science"]).slice(3)).toEqual(TOPICS.map((topic) => topic.id).filter((id) => !["top", "sports", "science"].includes(id)));
    expect(ids(["top"])[0]).toBe("top");
  });
});
