// Text with what can be followed in it made into links: a web address opens in a new tab, "@name" leads to that
// person's profile, and "#tag" to every post with it (lib/posts/tags.ts). Everything else is shown exactly as written. (Only http and https addresses are linked, and a link
// to another site says so to the browser: it is told nothing about where the reader came from, and search engines are
// told the site does not vouch for it.)
import Link from "next/link";

import { tagHref } from "@/lib/posts/tags";

const FOLLOWABLE = /(https?:\/\/[^\s<>"']+)|(^|[^A-Za-z0-9_@./-])@([A-Za-z0-9_]{3,30})(?![A-Za-z0-9_])|(^|[^\p{L}\p{N}_&/#])#([\p{L}\p{N}_]{2,40})(?![\p{L}\p{N}_])/gu;

export function LinkedText({ text, addresses = true, mentions = false, linkClassName = "underline underline-offset-2" }: { text: string; addresses?: boolean; mentions?: boolean; linkClassName?: string }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(FOLLOWABLE)) {
    const start = match.index;
    if (match[1]) {
      if (!addresses) continue;
      // (the full stop or bracket after an address is the sentence's, not the address's)
      const address = match[1].replace(/[.,;:!?)\]}'"]+$/, "");
      if (start > at) parts.push(text.slice(at, start));
      parts.push(
        <a key={start} href={address} target="_blank" rel="noopener noreferrer nofollow ugc" className={`break-all ${linkClassName}`}>
          {address}
        </a>,
      );
      at = start + address.length;
    } else if (match[5] !== undefined) {
      // a hashtag (not a number alone), linked wherever mentions are
      if (!mentions || /^\d+$/.test(match[5])) continue;
      const from = start + match[4].length;
      if (from > at) parts.push(text.slice(at, from));
      parts.push(
        <Link key={start} href={tagHref(match[5])} className={linkClassName}>
          #{match[5]}
        </Link>,
      );
      at = from + 1 + match[5].length;
    } else if (mentions) {
      const from = start + match[2].length;
      if (from > at) parts.push(text.slice(at, from));
      parts.push(
        <Link key={start} href={`/u/${match[3].toLowerCase()}`} className={linkClassName}>
          @{match[3]}
        </Link>,
      );
      at = from + 1 + match[3].length;
    }
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}
