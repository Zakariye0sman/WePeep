// Peeper, WePeep's character (components/peeper/peeper.tsx; docs/features/peeper.md). The rules that must hold: each
// mood is its own eyes; it blinks, peeks and looks about only where motion is wanted, and is still with "reduce motion";
// it is the logo's green on white or cream and a lighter green on dark; it is never on a serious screen (breaking news,
// an event, a post's page beside its label, the clips, the map); and it is the app's icon.
import { readFile } from "node:fs/promises";
import path from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Peeper, type PeeperMood } from "@/components/peeper/peeper";
import { EmptyState } from "@/components/shell/empty-state";
import { SERIOUS, seriousScreen } from "@/lib/peeper";

const draw = (props: Parameters<typeof Peeper>[0] = {}) => renderToStaticMarkup(createElement(Peeper, props));
const at = (...parts: string[]) => readFile(path.join(process.cwd(), ...parts), "utf8");

describe("Peeper's moods", () => {
  it("are each their own eyes, with the bar the same", () => {
    const moods: PeeperMood[] = ["curious", "happy", "sleepy", "surprised", "confused", "gentle"];
    const drawn = moods.map((mood) => draw({ mood, blink: false }));
    expect(new Set(drawn).size).toBe(moods.length);
    for (const one of drawn) expect(one).toContain('class="peeper-bar"');
    // happy: eyes closed, curved upward, with no pupils
    const happy = draw({ mood: "happy" });
    expect(happy.match(/<path d="M /g)).toHaveLength(2);
    expect(happy).not.toContain("peeper-pupil");
    // the others keep their shine
    expect(draw({ mood: "curious" }).match(/peeper-shine/g)).toHaveLength(2);
    // sleepy and gentle have lids part closed; surprised has bigger pupils
    expect(draw({ mood: "sleepy" })).toMatch(/<rect x="42.5" y="13.5" width="53" height="14.5"/);
    expect(draw({ mood: "surprised" })).toContain('r="19"');
  });
  it("says it is a picture only when given words, and is left to the words beside it otherwise", () => {
    expect(draw()).toContain('aria-hidden="true"');
    expect(draw({ label: "Peeper, looking about" })).toMatch(/role="img" aria-label="Peeper, looking about"/);
  });
  it("blinks, peeks and looks about when asked, each in its own time", () => {
    expect(draw()).toMatch(/class="peeper peeper-blink/);
    expect(draw({ peek: true, look: true })).toMatch(/peeper-peek peeper-look/);
    expect(draw({ blink: false })).not.toMatch(/class="[^"]*peeper-blink/);
    expect(draw()).toMatch(/--peeper-blink-every:[45](\.\d)?s/);
    // (risen part of the way, as the pull to refresh has it)
    expect(draw({ peek: 0.5 })).toContain("transform:translateY(23px)");
  });
});

describe("Peeper's look", () => {
  it("is the logo's green on white or cream, a lighter green on dark, and still with reduce motion", async () => {
    const css = await at("src", "app", "globals.css");
    expect(css).toContain("--peeper: #08753a;");
    expect(css).toContain("--peeper: #5cd69b;");
    expect(css).toContain(".peeper { flex: none; overflow: hidden; color: var(--peeper); }");
    // every movement only where motion is wanted
    const moving = css.slice(css.indexOf("/* ---- Peeper"), css.indexOf("/* ---- Screens that slide"));
    expect(moving).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s+\.peeper-blink \.peeper-lid \{ animation/);
    expect(moving.match(/animation:/g)).toHaveLength(3);
  });
  it("is the app's icon, drawn from the owner's picture on the owner's cream", async () => {
    const icons = await at("scripts", "make-icons.ts");
    expect(icons).toContain('const peeper = (await art("peeper.svg")).toString("utf8");');
    expect(icons).toContain('const CREAM = "#faf8ee";');
    expect(await at("assets", "peeper.svg")).toContain('<rect x="0" y="42" width="218" height="44" rx="22" fill="#08753a"/>');
  });
});

describe("where Peeper may not be", () => {
  it("is every serious screen: Breaking, a post's page, an event's page, a newsroom story, the clips, the map", async () => {
    expect(SERIOUS).toBe("data-serious");
    expect(await at("src", "app", "page.tsx")).toContain('data-serious={tab === "breaking" ? "" : undefined}');
    expect(await at("src", "app", "page.tsx")).toContain('emptyPeeper={tab === "breaking" ? undefined : "happy"}');
    expect(await at("src", "app", "post", "[id]", "page.tsx")).toContain('<div className="max-w-3xl" data-serious>');
    expect(await at("src", "app", "events", "[id]", "page.tsx")).toContain('<div className="max-w-3xl" data-serious>');
    expect(await at("src", "app", "news", "[id]", "page.tsx")).toContain('<article className="mx-auto max-w-2xl" data-serious>');
    expect(await at("src", "components", "clips", "clip-feed.tsx")).toContain("data-clips data-serious");
    expect(await at("src", "components", "maps", "news-map.tsx")).toContain("data-no-pull data-serious");
    // (and nothing on a post's page shows it: its replies' empty state included)
    expect(await at("src", "app", "post", "[id]", "page.tsx")).not.toMatch(/<Peeper|peeper=/);
    expect(await at("src", "app", "events", "[id]", "page.tsx")).not.toMatch(/<Peeper|peeper=/);
  });
  it("is everywhere the server cannot tell, so what shows Peeper on any screen shows its plainer form", () => {
    expect(seriousScreen()).toBe(true);
  });
  it("is an empty screen that has not asked for it", () => {
    // eslint-disable-next-line react/no-children-prop -- (the props as the component takes them)
    const plain = renderToStaticMarkup(createElement(EmptyState, { icon: "bell", children: "Nothing yet." }));
    expect(plain).not.toContain("peeper");
    // eslint-disable-next-line react/no-children-prop -- (the props as the component takes them)
    expect(renderToStaticMarkup(createElement(EmptyState, { peeper: "curious", children: "Nothing yet." }))).toContain('class="peeper');
  });
});
