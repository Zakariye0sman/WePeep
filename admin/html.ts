// How the portal's pages are written: as text, with everything taken from the database escaped. Posts, names and
// feedback are written by anyone, and a page must show them, never run them. (The pages also allow no script at all:
// server.ts. There is none in the portal.)

/** HTML that is already safe (made by `html`). Anything else put into a page is escaped first. */
export class Html {
  constructor(readonly text: string) {}
  toString(): string {
    return this.text;
  }
}

const ESCAPED: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => ESCAPED[character]);

const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** A moment, in this computer's own time. */
export const when = (date: Date) => WHEN.format(date);

function piece(value: unknown): string {
  if (value === null || value === undefined || typeof value === "boolean") return "";
  if (value instanceof Html) return value.text;
  if (Array.isArray(value)) return value.map(piece).join("");
  if (value instanceof Date) return escapeHtml(when(value));
  return escapeHtml(String(value));
}

/** Part of a page: html`<p>${text}</p>`, with `text` escaped (unless it is Html already). */
export function html(strings: TemplateStringsArray, ...values: unknown[]): Html {
  let text = strings[0];
  values.forEach((value, index) => {
    text += piece(value) + strings[index + 1];
  });
  return new Html(text);
}

/** The first `length` characters of a text, on one line. */
export function excerpt(text: string | null | undefined, length = 140): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > length ? `${flat.slice(0, length - 1).trimEnd()}…` : flat;
}

export type Tone = "good" | "bad" | "warn" | "plain";
export const badge = (text: string, tone: Tone = "plain") => html`<span class="badge badge-${tone}">${text}</span>`;

/** A form that changes something. It carries the portal's token, so only the portal's own pages can send it (server.ts). */
export const form = (action: string, token: string, fields: Html) =>
  html`<form method="post" action="${action}"><input type="hidden" name="token" value="${token}">${fields}</form>`;

/** A row of tabs, the current one marked. */
export const tabs = (items: { href: string; label: string; current: boolean }[]) =>
  html`<nav class="tabs" aria-label="Show">${items.map((item) => html`<a href="${item.href}"${item.current ? new Html(' aria-current="page"') : ""}>${item.label}</a>`)}</nav>`;

/** Someone, by their handle, linked to what the portal knows of them. */
export const who = (person: { id: string; username: string | null } | null | undefined) =>
  person ? html`<a href="/people/${person.id}">@${person.username ?? "(no username yet)"}</a>` : html`<span class="muted">(gone)</span>`;

export type Flash = { tone: "done" | "error"; text: string } | null;

/** What every page has around it. */
export type Frame = { title: string; at: string; flash: Flash; openFlags: number; newFeedback: number; actingAs: string | null; database: string };

const NAV = [
  ["/", "Overview"],
  ["/flags", "Flags"],
  ["/posts", "Posts"],
  ["/people", "People"],
  ["/feedback", "Feedback"],
  ["/requests", "Requests"],
] as const;

export function page(frame: Frame, body: Html): string {
  const count = (href: string) => {
    const waiting = href === "/flags" ? frame.openFlags : href === "/feedback" ? frame.newFeedback : 0;
    return waiting > 0 ? html` <span class="count">${waiting}</span>` : "";
  };
  return `<!doctype html>\n${html`<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${frame.title} - WePeep admin</title>
<link rel="stylesheet" href="/style.css">
<link rel="icon" href="/logo.png">
</head>
<body>
<header class="top">
<a class="brand" href="/"><img src="/logo.png" alt="" width="28" height="28">WePeep <span>admin</span></a>
<nav aria-label="Admin">${NAV.map(([href, label]) => html`<a href="${href}"${frame.at === href ? new Html(' aria-current="page"') : ""}>${label}${count(href)}</a>`)}</nav>
</header>
<main>
${frame.flash ? html`<p class="flash flash-${frame.flash.tone}" role="status">${frame.flash.text}</p>` : ""}
${body}
</main>
<footer class="foot">Only on this computer, and not part of the website or the app. Working on ${frame.database}${frame.actingAs ? html`, acting as @${frame.actingAs}` : ""}.</footer>
</body>
</html>`.text}`;
}

/** The page shown without the cookie: nothing about the site, only how to get in. */
export function lockedPage(): string {
  return `<!doctype html>\n${html`<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>WePeep admin</title><link rel="stylesheet" href="/style.css"></head>
<body><main class="locked"><img src="/logo.png" alt="" width="48" height="48"><h1>WePeep admin</h1><p>Open the portal with the link shown in its window when it started.</p></main></body>
</html>`.text}`;
}

export const STYLE = `
:root { --paper: #f7f2e7; --surface: #fffdf8; --ink: #1b1816; --soft: #5f574c; --rule: #e3d9c5; --brand: #08753a; --brand-ink: #076b35; --danger: #a3261e; --warn: #8a5a00; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
a { color: var(--brand-ink); }
code { font-size: 0.92em; }
.top { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.5rem; padding: 0.7rem 1.5rem; border-bottom: 1px solid var(--rule); background: var(--surface); }
.brand { display: flex; align-items: center; gap: 0.5rem; color: var(--ink); font-weight: 700; text-decoration: none; }
.brand span { color: var(--brand); font-weight: 600; }
.top nav { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.top nav a { padding: 0.35rem 0.75rem; border-radius: 999px; color: var(--soft); text-decoration: none; }
.top nav a[aria-current="page"] { background: var(--brand); color: #fff; }
.count { display: inline-block; min-width: 1.4em; padding: 0 0.35em; border-radius: 999px; background: var(--danger); color: #fff; font-size: 12px; text-align: center; }
main { max-width: 74rem; margin: 0 auto; padding: 1.5rem; }
main.locked { max-width: 30rem; padding-top: 6rem; text-align: center; }
h1 { margin: 0 0 1rem; font-size: 1.6rem; }
h2 { margin: 1.6rem 0 0.7rem; font-size: 1.15rem; }
h3 { margin: 0 0 0.4rem; font-size: 1rem; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr)); gap: 0.75rem; }
.stat { padding: 0.85rem 1rem; border: 1px solid var(--rule); border-radius: 12px; background: var(--surface); }
.stat b { display: block; font-size: 1.55rem; }
.stat span { color: var(--soft); font-size: 13px; }
.card { margin-bottom: 0.9rem; padding: 1rem 1.1rem; border: 1px solid var(--rule); border-radius: 12px; background: var(--surface); }
.card > :last-child { margin-bottom: 0; }
table { width: 100%; border-collapse: separate; border-spacing: 0; background: var(--surface); border: 1px solid var(--rule); border-radius: 12px; overflow: hidden; }
th, td { padding: 0.55rem 0.75rem; border-bottom: 1px solid var(--rule); text-align: left; vertical-align: top; }
tr:last-child td { border-bottom: 0; }
th { color: var(--soft); font-size: 13px; font-weight: 600; }
.muted { color: var(--soft); }
.small { font-size: 13px; }
.badge { display: inline-block; padding: 0 0.5rem; border: 1px solid currentColor; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.badge-good { color: var(--brand-ink); }
.badge-bad { color: var(--danger); }
.badge-warn { color: var(--warn); }
.badge-plain { color: var(--soft); }
.flash { padding: 0.7rem 1rem; border-radius: 10px; }
.flash-done { background: #e3f3ea; color: #0b5a33; }
.flash-error { background: #f8e1df; color: #8a1f17; }
form { margin: 0; }
label { display: block; margin: 0.6rem 0 0.25rem; font-weight: 600; font-size: 14px; }
textarea, input[type=text], input[type=search], select { width: 100%; padding: 0.5rem 0.6rem; border: 1px solid var(--rule); border-radius: 8px; background: #fff; color: var(--ink); font: inherit; }
textarea { min-height: 4.5rem; resize: vertical; }
.row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin-top: 0.6rem; }
.row > input[type=search] { flex: 1; width: auto; min-width: 12rem; }
button { padding: 0.45rem 0.95rem; border: 1px solid var(--rule); border-radius: 999px; background: #fff; color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; }
button.go { background: var(--brand); border-color: var(--brand); color: #fff; }
button.stop { background: var(--danger); border-color: var(--danger); color: #fff; }
.tabs { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
.tabs a { padding: 0.3rem 0.85rem; border: 1px solid var(--rule); border-radius: 999px; background: var(--surface); color: var(--soft); text-decoration: none; }
.tabs a[aria-current="page"] { border-color: var(--brand); color: var(--brand-ink); font-weight: 600; }
.media { display: flex; flex-wrap: wrap; gap: 0.75rem; margin: 0.75rem 0; }
.media img, .media video { max-width: 22rem; max-height: 22rem; border: 1px solid var(--rule); border-radius: 10px; background: #000; }
.thumb { width: 4.5rem; height: 4.5rem; object-fit: cover; border-radius: 8px; border: 1px solid var(--rule); }
.quote { margin: 0.5rem 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.facts { display: grid; grid-template-columns: max-content 1fr; gap: 0.3rem 0.9rem; margin: 0; }
.facts dt { color: var(--soft); }
.facts dd { margin: 0; overflow-wrap: anywhere; }
.two { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 1.25rem; align-items: start; }
@media (max-width: 860px) { .two { grid-template-columns: 1fr; } }
details summary { cursor: pointer; color: var(--soft); }
.danger { border-color: #e9c3bf; }
.space { margin-top: 1rem; }
.foot { padding: 1.5rem; color: var(--soft); font-size: 13px; text-align: center; }
`;
