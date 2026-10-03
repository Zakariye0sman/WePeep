// Prosophic as an installed app: what the manifest promises a phone is really there, a link shared from another app
// becomes the story a post is about, the offline page needs nothing it cannot have offline, and the Android link file
// says nothing until there is an Android app.
import { readFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import manifest from "@/app/manifest";
import { SHARE_PARAMS, assetLinks, sharedStory } from "@/lib/app";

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
    expect(page).not.toMatch(/<link\b|<img\b|<script[^>]*\bsrc=|url\(|@import|https?:\/\//i);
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
