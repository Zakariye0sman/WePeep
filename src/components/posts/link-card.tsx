"use client";

// The link a post gives, as a card (lib/posts/link-previews.ts): the page's picture (a small copy, from this site), its site,
// its title and a line from it. Asked for once the post is on the screen; nothing is shown if the page says nothing. The
// reader's browser goes to the page only when they tap it.
import { useEffect, useState } from "react";

import type { LinkCard as Card } from "@/lib/posts/link-previews";

export function LinkCard({ postId }: { postId: string }) {
  const [card, setCard] = useState<Card | null>(null);
  const [picture, setPicture] = useState(true);

  useEffect(() => {
    let live = true;
    fetch(`/api/posts/${encodeURIComponent(postId)}/preview`, { cache: "no-store" })
      .then((answer) => (answer.ok ? (answer.json() as Promise<Card>) : null))
      .then((found) => live && found?.title && setCard(found))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [postId]);

  if (!card) return null;
  return (
    <a href={card.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="mt-3 block overflow-hidden rounded-lg border border-rule bg-raised hover:border-rule-strong" data-link-card>
      {card.picture && picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small copy this site made of the page's picture
        <img src={card.picture} alt="" loading="lazy" className="aspect-[1.91/1] w-full bg-surface object-cover" onError={() => setPicture(false)} />
      ) : null}
      <span className="block p-3">
        <span className="block truncate text-xs font-semibold uppercase tracking-wide text-ink-soft">{card.siteName || card.host}</span>
        <span className="mt-0.5 block font-semibold leading-snug">{card.title}</span>
        {card.description ? <span className="mt-0.5 line-clamp-2 block text-sm text-ink-soft">{card.description}</span> : null}
      </span>
    </a>
  );
}
