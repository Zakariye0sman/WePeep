// The daily briefing by email (lib/posts/briefing.ts; the owner, 6 November 2026): what it says, and the link that stops
// it, which works for the person it was sent to alone. Against a real (temporary) database. The posts are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { briefingEmail, briefingStopToken, briefingStopValid } = await import("@/lib/posts/briefing");
type Post = Parameters<typeof briefingEmail>[0][number];

const post = (id: string, headline: string, status: string, place: string | null) =>
  ({ id, headline, body: "What happened, in full.", status, stance: "FIRSTHAND", type: "REPORT", clip: false, parentId: null, media: [], location: place ? { name: place, slug: place.toLowerCase() } : null }) as unknown as Post;

describe("the briefing by email", () => {
  it("lists each post with its label, what and where, and link, says why it came, and how to stop it", () => {
    const base = new URL("https://wepeop.example");
    const mail = briefingEmail([post("p1", "The ferry is running again", "VERIFIED", "Ashby Vale"), post("p2", "Market hall <reopened>", "UNVERIFIED", null)], base, "https://wepeop.example/api/briefing/stop?u=a&t=b", new Date("2026-11-06T07:00:00Z"), "Europe/London");
    expect(mail.subject).toMatch(/^Your WePeop briefing, Friday,? 6 November$/);
    expect(mail.text).toContain("1. The ferry is running again\n   Verified · Report from Ashby Vale\n   https://wepeop.example/post/p1");
    expect(mail.text).toContain("2. Market hall <reopened>");
    expect(mail.text).toContain("Stop these emails: https://wepeop.example/api/briefing/stop?u=a&t=b");
    expect(mail.html).toContain("Market hall &lt;reopened&gt;");   // (escaped in the page)
    expect(mail.html).not.toMatch(/<img|<script/i);   // (nothing in it reports back when it is opened)
  });

  it("stops by a link that works for the one it was sent to alone", () => {
    const token = briefingStopToken("person-a");
    expect(briefingStopValid("person-a", token)).toBe(true);
    expect(briefingStopValid("person-b", token)).toBe(false);
    expect(briefingStopValid("person-a", `${token}x`)).toBe(false);
    expect(briefingStopValid("person-a", "")).toBe(false);
  });
});
