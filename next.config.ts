import type { NextConfig } from "next";

/** The name the live site is reached at (from AUTH_URL), or "" on a developer's machine. */
function siteName(): string {
  try {
    const { hostname } = new URL(process.env.AUTH_URL ?? "");
    return hostname === "localhost" || hostname.startsWith("127.") || hostname.startsWith("www.") ? "" : hostname;
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  // The browser tests build into a folder of their own (scripts/e2e-server.mjs), so they can run beside `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // (the live build checks the types first, in a process of its own, and only then builds: on this computer, with
  // little memory to spare, the build's own check beside everything it holds ran out of it; scripts/live.mjs)
  typescript: { ignoreBuildErrors: process.env.WEPEOP_TYPES_CHECKED === "1" },
  // (and it collects its pages with as many helpers as it is told, one on this computer: three at once ran it out of
  // memory, 12 November 2026. Elsewhere, as many as Next.js chooses)
  experimental: { cpus: Number(process.env.WEPEOP_BUILD_CPUS) || undefined },
  // No development badge in the corner of the page: it sits on top of the notice about cookies (bottom left) and takes
  // the press meant for its button. Errors are still shown.
  devIndicators: false,
  // (what the site is built with is nobody's business)
  poweredByHeader: false,
  // Loaded as they are, not bundled: ffmpeg-static finds its ffmpeg program next to its own files, which bundling
  // moves (without this every video upload fails), and the Content Credentials library is a compiled program.
  serverExternalPackages: ["ffmpeg-static", "@contentauth/c2pa-node", "@simplewebauthn/server"],
  // The site lives at its bare name (prosophic.com): someone who types "www." in front is sent there. One address
  // means one sign-in (a cookie for one name is not sent to the other), and it is the address registered with Google.
  // Sent with every page, now that the site is on the open internet: the browser is told not to guess what a file
  // is, never to show the site inside another site's frame (where a press could be tricked out of someone), to say
  // little about where a reader came from, that only this site itself may ask for the camera and the microphone (the
  // app records clips with them), and, on the live site, to come back by https only. All but a post's card for other
  // websites (/embed/<id>, lib/site/embed.ts), which is made to be framed, runs nothing, and sends its own rules.
  async headers() {
    return [
      {
        source: "/:path((?!embed/).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), payment=(), usb=()" },
          // (another site cannot reach into a window of this one it opened, or load this site's files into its own pages)
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-site" },
          ...(siteName() ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
        ],
      },
    ];
  },
  async redirects() {
    const site = siteName();
    // (the Debate section was closed on 8 October 2026: an old link to it goes Home)
    const closed = [
      { source: "/debate", destination: "/", permanent: false },
      // (setting up lost its "How it works" step on 14 October 2026: what it said is on How it works. "Staying
      // safe" went the same day and came back, with choices of its own, on 29 October 2026: the owner's spec)
      { source: "/welcome/how", destination: "/welcome/place", permanent: false },
      // (Local was renamed Discover on 14 October 2026, its address with it: a link to the old one still arrives)
      { source: "/local", destination: "/discover", permanent: true },
      { source: "/local/:place", destination: "/discover/:place", permanent: true },
      // (the Good news page was the #goodnews tag's page twice over; on 5 November 2026 the owner kept the tag alone)
      { source: "/good-news", destination: "/tag/goodnews", permanent: true },
      // ("What's happening?" and the assignment board are one page, Requests, since 5 November 2026: the owner)
      { source: "/ask", destination: "/requests#ask", permanent: true },
      { source: "/board", destination: "/requests#coverage", permanent: true },
      // (the public record is on the Transparency page, under its numbers, since 5 November 2026: the owner)
      { source: "/flags", destination: "/transparency#record", permanent: true },
      // (one Help page since 5 November 2026, the owner: How it works, How to report and the Rules are its parts; an old
      // link's own anchor, such as #labels, is kept by the browser)
      { source: "/how-it-works", destination: "/help", permanent: true },
      { source: "/learn", destination: "/help#how-to-report", permanent: true },
      { source: "/rules", destination: "/help#rules", permanent: true },
      // (setting up is the name, the place and the topics since 5 November 2026: the other steps' addresses carry on)
      { source: "/welcome/profile", destination: "/welcome/place", permanent: false },
      { source: "/welcome/safety", destination: "/welcome/place", permanent: false },
      { source: "/welcome/labels", destination: "/welcome/place", permanent: false },
      { source: "/welcome/follow", destination: "/welcome/done", permanent: false },
      // (fewer screens, 5 November 2026: what was on a page of its own is a part of another now)
      { source: "/you/scheduled", destination: "/outbox#scheduled", permanent: true },
      { source: "/you/history", destination: "/saved#watched", permanent: true },
      { source: "/u/:username/followers", destination: "/u/:username/follows?tab=followers", permanent: true },
      { source: "/u/:username/following", destination: "/u/:username/follows?tab=following", permanent: true },
      { source: "/events/:id/angles", destination: "/events/:id#angles", permanent: true },
      { source: "/post/:id/source", destination: "/post/:id?spread=1#spread", permanent: true },
      { source: "/discover/:place/reporters", destination: "/discover/:place?reporters=1#reporters", permanent: true },
      { source: "/you/find-friends", destination: "/search#people-you-know", permanent: true },
      { source: "/post/:id/insights", destination: "/you/dashboard?post=:id#insights", permanent: true },
      // (the Inbox is one page since 6 November 2026: its notifications, requests and archive are views of it)
      { source: "/notifications", has: [{ type: "query" as const, key: "show", value: "mentions" }], destination: "/inbox?view=notifications&list=mentions", permanent: true },
      { source: "/notifications", destination: "/inbox?view=notifications", permanent: true },
      { source: "/messages", has: [{ type: "query" as const, key: "box", value: "(?<box>requests|archived)" }], destination: "/inbox?view=:box", permanent: true },
      { source: "/messages", destination: "/inbox", permanent: true },
      // (the News page went into Home on 22 October 2026: an old link to a story goes to its own page, any other Home)
      { source: "/news", has: [{ type: "query" as const, key: "read", value: "(?<read>[0-9a-f]{16})" }, { type: "query" as const, key: "show", value: "score" }], destination: "/news/:read#reliability", permanent: true },
      { source: "/news", has: [{ type: "query" as const, key: "read", value: "(?<read>[0-9a-f]{16})" }], destination: "/news/:read", permanent: true },
      { source: "/news", destination: "/", permanent: false },
    ];
    return site ? [{ source: "/:path*", has: [{ type: "host" as const, value: `www.${site}` }], destination: `https://${site}/:path*`, permanent: true }, ...closed] : closed;
  },
};

export default nextConfig;
