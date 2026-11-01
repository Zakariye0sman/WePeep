"use client";

// Who is signed in, for the parts of a page drawn in the browser that need to know (a post's menu: one's own post is
// edited, someone else's can be muted or reported; a quoted post by someone they muted or blocked is not shown: `quiet`).
// Set once, by the layout; null for someone not signed in.
import { createContext, useContext } from "react";

export type SignedIn = { id: string; username: string | null; quiet: string[]; coverSensitive: boolean; teen?: boolean } | null;

const Viewer = createContext<SignedIn>(null);

export function ViewerProvider({ viewer, children }: { viewer: SignedIn; children: React.ReactNode }) {
  return <Viewer value={viewer}>{children}</Viewer>;
}

export function useViewer(): SignedIn {
  return useContext(Viewer);
}
