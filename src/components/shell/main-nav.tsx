"use client";

// The website's menu: the places, in the bar at the top. The one a person is in is outlined in the logo's green (the
// owner's choice), and so is one while it is being pressed. (In the app the places are the tabs along the bottom:
// components/shell/app-shell.tsx.)
//
// ("How it works" is not one of them: the owner took it out of the bar. It is at the foot of every page, and on the
// "You" screen in the app.)
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/components/shell/language";

const PLACES = [
  { href: "/", label: "Reports" },
  { href: "/clips", label: "Clips" },
  { href: "/discover", label: "Discover" },
];

/** The place a page belongs to: its own, or the one it sits under. None for a page that belongs to no place. */
export function placeOf(path: string): string | null {
  if (path === "/") return "/";
  for (const { href } of PLACES) {
    if (href !== "/" && (path === href || path.startsWith(`${href}/`))) return href;
  }
  return null;
}

export function MainNav() {
  const here = placeOf(usePathname());
  const t = useT();
  return (
    <nav aria-label="Main" className="order-last -mx-1 flex w-full min-w-0 items-center gap-1 overflow-x-auto pt-1 text-sm font-semibold app:hidden sm:order-none sm:mx-0 sm:w-auto sm:flex-1 sm:pt-0">
      {PLACES.map((place) => (
        <Link
          key={place.href}
          href={place.href}
          transitionTypes={["nav-tab"]}
          aria-current={here === place.href ? "page" : undefined}
          className={`whitespace-nowrap rounded-md border-2 px-3 py-1.5 active:border-brand active:text-brand-ink ${
            here === place.href ? "border-brand text-brand-ink" : "border-transparent text-ink-soft hover:bg-surface hover:text-ink"
          }`}
        >
          {t(place.label)}
        </Link>
      ))}
    </nav>
  );
}
