"use client";

// Leaves something out on certain pages: the bar across the top is not shown on the sign-in pages, which have the logo
// and nothing else above the form.
import { usePathname } from "next/navigation";

export function ExceptOn({ prefixes, children }: { prefixes: string[]; children: React.ReactNode }) {
  const path = usePathname();
  return prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`)) ? null : children;
}
