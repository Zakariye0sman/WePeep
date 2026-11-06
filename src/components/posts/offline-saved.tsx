"use client";

// Saved posts readable with no connection (the owner, 6 November 2026, as Apple News, Google News and Pocket have it):
// while someone is signed in, the latest posts they saved are kept on this device, each one's page with its styles and
// pictures (not its videos: too large), in the device's cache (SAVED_CACHE), with a list of them (SAVED_INDEX) that the
// offline page shows. The service worker reads them when there is no connection (public/sw.js). Kept in step when the app
// opens, comes back online, or a post is saved or unsaved (SAVED, components/posts/save-button.tsx): what is no longer
// saved, or was taken down, goes; signing out, or another account signing in, empties it.
import { useEffect } from "react";

import { SAVED } from "@/components/posts/save-button";
import { useViewer } from "@/components/shell/signed-in";
import { SAVED_CACHE, SAVED_INDEX } from "@/lib/site";

type Kept = { id: string; title: string; files: string[] };
type Index = { owner: string; posts: Kept[] };

async function indexOf(cache: Cache): Promise<Index | null> {
  try {
    return ((await (await cache.match(SAVED_INDEX))?.json()) as Index | undefined) ?? null;
  } catch {
    return null;
  }
}

/** One post's page, and the files it shows that a page needs to be read (its styles, its pictures). */
async function keep(cache: Cache, id: string): Promise<string[] | null> {
  const address = `/post/${id}`;
  const page = await fetch(address, { credentials: "same-origin", cache: "no-store" });
  if (!page.ok || page.redirected) return null;
  const html = await page.clone().text();
  await cache.put(address, page);
  const files = new Set<string>();
  for (const found of html.matchAll(/(?:href|src)="(\/_next\/static\/[^"?#]+\.css)"/g)) files.add(found[1]);
  // (pictures alone: a video is too large to keep; its poster, a picture of it, stands for it)
  for (const found of html.matchAll(/<img\b[^>]*?\ssrc="(\/media\/[A-Za-z0-9_-]+(?:\/small)?)"/g)) files.add(found[1]);
  for (const found of html.matchAll(/\sposter="(\/media\/[A-Za-z0-9_-]+(?:\/small)?)"/g)) files.add(found[1]);
  const wanted = [...files].slice(0, 16);
  for (const file of wanted) if (!(await cache.match(file))) await cache.add(file).catch(() => undefined);
  return wanted;
}

export function OfflineSaved() {
  const viewer = useViewer();
  const me = viewer?.id ?? null;
  useEffect(() => {
    if (typeof caches === "undefined") return;
    let running = false;
    let again = false;
    const sync = async () => {
      if (!me) {
        await caches.delete(SAVED_CACHE);
        return;
      }
      if (!navigator.onLine) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        let cache = await caches.open(SAVED_CACHE);
        let index = await indexOf(cache);
        if (index && index.owner !== me) {
          await caches.delete(SAVED_CACHE);
          cache = await caches.open(SAVED_CACHE);
          index = null;
        }
        const answer = await fetch("/api/saved/offline", { cache: "no-store" });
        if (!answer.ok) return;
        const { posts } = (await answer.json()) as { posts: { id: string; title: string }[] };
        const before = new Map((index?.posts ?? []).map((post) => [post.id, post]));
        const now: Kept[] = [];
        for (const post of posts) {
          const files = before.get(post.id)?.files ?? (await keep(cache, post.id).catch(() => null));
          if (files) now.push({ id: post.id, title: post.title, files });
        }
        // (what is no longer saved, or was taken down: its page, and the files no other kept post shows)
        const still = new Set(now.flatMap((post) => post.files));
        for (const post of before.values()) {
          if (now.some((one) => one.id === post.id)) continue;
          await cache.delete(`/post/${post.id}`);
          for (const file of post.files) if (!still.has(file)) await cache.delete(file);
        }
        await cache.put(SAVED_INDEX, new Response(JSON.stringify({ owner: me, posts: now } satisfies Index), { headers: { "content-type": "application/json" } }));
      } catch {
        /* the device's storage refused, or the connection went: tried again next time */
      } finally {
        running = false;
        if (again) {
          again = false;
          void sync();
        }
      }
    };
    const soon = () => void sync();
    soon();
    window.addEventListener(SAVED, soon);
    window.addEventListener("online", soon);
    return () => {
      window.removeEventListener(SAVED, soon);
      window.removeEventListener("online", soon);
    };
  }, [me]);
  return null;
}
