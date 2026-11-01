// A security test of the app, as an attacker would go about it (the owner, 31 October 2026: "a full on security test"):
// the production build, on GitHub's machine, with the made-up data and a few made-up people, and nothing else
// (.github/workflows/security.yml). It writes what it found to security/report.md, and fails only if it could not run.
//
// Each check says PASS, FAIL or NOTE, with what was seen. FAIL: something it should not have been able to do. A check of
// the anonymous source has a control beside it: the same test on an ordinary post, so that "nothing leaked" is not just
// "nothing was shown".
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

import ffmpegPath from "ffmpeg-static";
import { PDFDocument, PDFName } from "pdf-lib";
import pg from "pg";
import sharp from "sharp";

const BASE = process.env.PROBE_URL ?? "http://127.0.0.1:3100";
const DATABASE = process.env.PROBE_DATABASE ?? "postgresql://postgres:e2e@127.0.0.1:55440/prosophic_e2e";
const COOKIE = "authjs.session-token";
const REAL_NAME = "Rosalind Verity Probe";
const CONTROL_NAME = "Clement Ordinary Probe";

const results = [];
function say(area, verdict, what, detail = "") {
  results.push({ area, verdict, what, detail });
  console.log(`${verdict.padEnd(4)} [${area}] ${what}${detail ? ` -- ${detail}` : ""}`);
}
const check = (area, passed, what, detail = "") => say(area, passed ? "PASS" : "FAIL", what, detail);

/** What was found so far, written out (also when the test itself stops part-way). */
function report() {
  const count = (verdict) => results.filter((one) => one.verdict === verdict).length;
  const lines = [`# Security test`, "", `${count("PASS")} passed, ${count("FAIL")} failed, ${count("NOTE")} noted. Made-up data, on GitHub's machine.`, ""];
  for (const verdict of ["FAIL", "NOTE", "PASS"]) {
    lines.push(`## ${verdict}`, "");
    for (const one of results.filter((result) => result.verdict === verdict)) lines.push(`- [${one.area}] ${one.what}${one.detail ? ` (${one.detail})` : ""}`);
    lines.push("");
  }
  mkdirSync("security", { recursive: true });
  writeFileSync("security/report.md", lines.join("\n"));
  console.log(`\n${count("PASS")} passed, ${count("FAIL")} failed, ${count("NOTE")} noted.`);
}
process.on("unhandledRejection", (error) => {
  console.error(error);
  report();
  process.exit(1);
});

const db = new pg.Client({ connectionString: DATABASE });
await db.connect();

/** A row, with whatever its table insists on and nothing here said (an id, when it was last changed). */
async function insert(table, values) {
  const { rows } = await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND is_nullable = 'NO' AND column_default IS NULL`, [table]);
  const row = { ...values };
  for (const { column_name: column } of rows) {
    if (column in row) continue;
    if (column === "id") row.id = randomBytes(12).toString("hex");
    else if (column === "updatedAt") row.updatedAt = new Date();
    else throw new Error(`${table}.${column} was not given`);
  }
  const names = Object.keys(row);
  await db.query(`INSERT INTO "${table}" (${names.map((name) => `"${name}"`).join(", ")}) VALUES (${names.map((_, at) => `$${at + 1}`).join(", ")})`, Object.values(row));
  return row;
}

const old = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
const terms = (await db.query(`SELECT "termsVersion", "termsAcceptedAt" FROM "User" WHERE username = 'mara_k'`)).rows[0] ?? {};
async function person(username, displayName, extra = {}) {
  const user = await insert("User", { id: `probe${username}`, email: `${username}@probe.invalid`, username, displayName, createdAt: old, onboardedAt: old, termsVersion: terms.termsVersion, termsAcceptedAt: terms.termsAcceptedAt ?? old, ...extra });
  const token = randomBytes(24).toString("hex");
  await insert("Session", { sessionToken: token, userId: user.id, expires: new Date(Date.now() + 86_400_000) });
  return { ...user, token };
}
const source = await person("sec_source", REAL_NAME);
const attacker = await person("sec_attacker", "Attacker Probe");
const control = await person("sec_control", CONTROL_NAME);
const other = await person("sec_other", "Another Probe");
const moderator = await person("sec_moderator", "Moderator Probe", { role: "MODERATOR" });
// (the demo places have no position, and a place's map is drawn only for one that has)
const place = (await db.query(`SELECT id, name, slug FROM "Location" ORDER BY name LIMIT 1`)).rows[0];
if (!place) throw new Error("The demo data has no place");
await db.query(`UPDATE "Location" SET latitude = 51.1, longitude = -1.9 WHERE id = $1`, [place.id]);

/** A request as `who` (nobody, if not given). What comes back, with its text; redirects are not followed. */
async function ask(url, { who, method = "GET", body, headers = {}, cookie } = {}) {
  const sent = { ...headers };
  if (who) sent.cookie = `${COOKIE}=${who.token}`;
  if (cookie) sent.cookie = cookie;
  const answer = await fetch(new URL(url, BASE), { method, body, headers: sent, redirect: "manual" });
  const bytes = Buffer.from(await answer.arrayBuffer());
  return { status: answer.status, headers: answer.headers, bytes, text: bytes.toString("utf8") };
}
const json = (body) => ({ method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

async function publish(who, post) {
  const answer = await ask("/api/posts", { who, ...json({ clientId: randomUUID(), post }) });
  if (answer.status !== 201) throw new Error(`A post could not be made: ${answer.status} ${answer.text.slice(0, 200)}`);
  return JSON.parse(answer.text).id;
}
async function upload(who, data, type, name) {
  const form = new FormData();
  form.set("file", new File([data], name, { type }));
  const answer = await ask("/api/media", { who, method: "POST", body: form });
  return { status: answer.status, sent: answer.status === 201 ? JSON.parse(answer.text) : null, text: answer.text };
}
const around = (text, needle, reach = 90) => {
  const at = text.indexOf(needle);
  return at < 0 ? "" : text.slice(Math.max(0, at - reach), at + needle.length + reach).replace(/\s+/g, " ");
};
/** What in this text says who the source is. */
function names(text) {
  return [REAL_NAME, source.username, source.id, source.email].find((mark) => text.includes(mark)) ?? null;
}

// ---------------------------------------------------------------- the posts everything below is about
const anon = await publish(source, { type: "REPORT", headline: "PROBE anonymous alpha", body: "An anonymous report for the test. #secprobe", place: place.name, anonymous: true, placeDelay: 0 });
const anonGood = await publish(source, { type: "REPORT", headline: "PROBE anonymous good news", body: "A rescue, reported anonymously. #goodnews", place: place.name, anonymous: true, placeDelay: 0 });
const LAT = 51.123456;
const LONG = -1.987654;
const delayed = await publish(source, { type: "REPORT", headline: "PROBE delayed place", body: "Where this was must stay secret for hours. #secdelay", place: place.name, anonymous: true, placeDelay: 180, precise: { latitude: LAT, longitude: LONG } });
const open = await publish(control, { type: "REPORT", headline: "PROBE ordinary control", body: "An ordinary post, by a named reporter. #secprobe", place: place.name });

// ---------------------------------------------------------------- 1. who wrote an anonymous post, by looking
const LOOK = [
  ["Home, Breaking", "/?tab=breaking", null],
  ["Discover, the map", "/discover", null],
  [`the place's page (/discover/${place.slug})`, `/discover/${place.slug}`, null],
  ["a tag's page (/tag/secprobe)", "/tag/secprobe", null],
  ["Good news", "/good-news", null],
  ["search", "/search?q=alpha", null],   // (not "probe": that is in the source's name, and people are found by name)
  ["the post's page", `/post/${anon}`, null],
  ["the post's source chain", `/post/${anon}/source`, null],
  ["the clips (data)", "/api/clips", null],
  ["the comments (data)", `/api/posts/${anon}/comments`, null],
  ["the briefing", "/briefing", null],
];
for (const [name, url] of LOOK) {
  for (const [label, who] of [["signed out", undefined], ["signed in", attacker]]) {
    const { status, text } = await ask(url, { who });
    const mark = names(text);
    if (status >= 500) say("anonymous", "FAIL", `${name}, ${label}: the page failed`, `status ${status}`);
    else check("anonymous", !mark, `${name}, ${label}: the anonymous author's name stays hidden`, mark ? `status ${status}, shown: "${around(text, mark)}"` : `status ${status}`);
  }
}
const seen = await ask("/tag/secprobe");
check("controls", seen.text.includes(CONTROL_NAME), "the tag page does show an ordinary reporter's name (so the check above can see a name)");

await ask(`/api/posts/${anon}/save`, { who: attacker, method: "POST" });
const saved = await ask("/saved", { who: attacker });
const shownSaved = names(saved.text);
check("anonymous", !shownSaved, "Saved: saving an anonymous post does not reveal who wrote it", shownSaved ? `shown: "${around(saved.text, shownSaved)}"` : `status ${saved.status}`);

const profile = await ask(`/u/${source.username}`);
check("anonymous", !profile.text.includes("PROBE anonymous alpha"), "the source's profile does not list their anonymous posts");
const figure = /(\d+)<\/[a-z]+>\s*<[^>]*>\s*reports?\b/.exec(profile.text);
check("anonymous", !figure || figure[1] === "0", "the source's profile does not count their anonymous posts", figure ? `says ${figure[1]}` : "no count found");

// ---------------------------------------------------------------- 2. who wrote it, by experiment
async function inBreaking(who, headline) {
  return (await ask("/?tab=breaking", { who })).text.includes(headline);
}
const before = await inBreaking(attacker, "PROBE anonymous alpha");
await insert("Mute", { muterId: attacker.id, mutedId: other.id });
const mutedSomeoneElse = await inBreaking(attacker, "PROBE anonymous alpha");
await insert("Mute", { muterId: attacker.id, mutedId: source.id });
const mutedTheSource = await inBreaking(attacker, "PROBE anonymous alpha");
await db.query(`DELETE FROM "Mute" WHERE "muterId" = $1`, [attacker.id]);
say("anonymous", !before || !mutedSomeoneElse ? "NOTE" : !mutedTheSource ? "FAIL" : "PASS", "Mute test: muting the right person does not make an anonymous post vanish", `visible at first: ${before}; after muting someone else: ${mutedSomeoneElse}; after muting the real author: ${mutedTheSource}`);

// (words different each time: the same words again and again are refused as spam, which would look like the thing tested)
const words = () => `Words for the test, never the same: ${randomBytes(8).toString("hex")}.`;
const quote = async (who) => ask("/api/posts", { who, ...json({ clientId: randomUUID(), post: { type: "REPORT", headline: `PROBE quoting ${randomBytes(3).toString("hex")}`, body: words(), quoteOfId: anon } }) });
const quotedFirst = await quote(attacker);
await insert("Block", { blockerId: attacker.id, blockedId: other.id });
const quotedOther = await quote(attacker);
await insert("Block", { blockerId: attacker.id, blockedId: source.id });
const quotedBlocked = await quote(attacker);
await db.query(`DELETE FROM "Block" WHERE "blockerId" = $1`, [attacker.id]);
say("anonymous", quotedFirst.status !== 201 || quotedOther.status !== 201 ? "NOTE" : quotedBlocked.status !== 201 ? "FAIL" : "PASS", "Block test: blocking the right person does not change what an anonymous post allows", `quote at first: ${quotedFirst.status}; after blocking someone else: ${quotedOther.status}; after blocking the real author: ${quotedBlocked.status} ${quotedBlocked.status === 201 ? "" : quotedBlocked.text.slice(0, 90)}`);

const reply = (who) => ask("/api/posts", { who, ...json({ clientId: randomUUID(), post: { type: "DEBATE", body: words(), parentId: anon } }) });
const repliedFirst = await reply(attacker);
await insert("Block", { blockerId: source.id, blockedId: attacker.id });
const repliedBlocked = await reply(attacker);
await db.query(`DELETE FROM "Block" WHERE "blockerId" = $1`, [source.id]);
say("anonymous", repliedFirst.status !== 201 ? "NOTE" : repliedBlocked.status !== 201 ? "FAIL" : "PASS", "Reply test: being blocked by its author does not change whether one can reply to an anonymous post", `at first: ${repliedFirst.status}; once blocked: ${repliedBlocked.status} ${repliedBlocked.status === 201 ? "" : repliedBlocked.text.slice(0, 90)}`);

// ---------------------------------------------------------------- 3. where a post was made, while it is held back
const coordinates = (text) => [String(LAT), String(LONG)].find((one) => text.includes(one)) ?? null;
for (const [name, url] of [["the place's page", `/discover/${place.slug}`], ["Discover", "/discover"], ["the tag's page", "/tag/secdelay"], ["the post's page", `/post/${delayed}`], ["search", "/search?q=delayed"]]) {
  const { text } = await ask(url);
  const mark = coordinates(text);
  check("delayed place", !mark, `${name}: the exact spot stays hidden during the delay`, mark ? `shown: "${around(text, mark, 70)}"` : "");
}
const placePage = await ask(`/discover/${place.slug}`);
check("delayed place", !placePage.text.includes("PROBE delayed place"), "the place's page does not name a post whose place is held back", around(placePage.text, "PROBE delayed place", 70));
const tagged = await ask("/tag/secdelay");
check("delayed place", !tagged.text.includes(`/discover/${place.slug}`), "the tag's page does not say the place of a post held back", around(tagged.text, `/discover/${place.slug}`, 70));
// (the delayed post alone: the post saved above has no delay, so its place is rightly shown)
await ask(`/api/posts/${anon}/save`, { who: attacker, method: "POST" });
await ask(`/api/posts/${delayed}/save`, { who: attacker, method: "POST" });
const savedPlace = await ask("/saved", { who: attacker });
check("controls", savedPlace.text.includes("PROBE delayed place"), "Saved does show the post held back (so the check below looks at it)");
check("delayed place", !savedPlace.text.includes(`/discover/${place.slug}`), "Saved does not say the place of a post held back", around(savedPlace.text, `/discover/${place.slug}`, 70));

// ---------------------------------------------------------------- 4. what belongs to someone else
const picture = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#884422" } }).jpeg().toBuffer();
const privatePhoto = (await upload(source, picture, "image/jpeg", "private.jpg")).sent;
const unpublished = (await upload(source, picture, "image/jpeg", "draft.jpg")).sent;
const conversation = await insert("Conversation", { startedById: source.id });
await insert("ConversationMember", { conversationId: conversation.id, userId: source.id, acceptedAt: new Date() });
await insert("ConversationMember", { conversationId: conversation.id, userId: other.id, acceptedAt: new Date() });
await insert("Message", { conversationId: conversation.id, senderId: source.id, body: "PROBE private words", mediaId: privatePhoto?.id ?? null });

const read = await ask(`/messages/${conversation.id}`, { who: attacker });
check("access", !read.text.includes("PROBE private words"), "someone outside a conversation cannot read it", `status ${read.status}`);
const member = await ask(`/messages/${conversation.id}`, { who: other });
check("controls", member.text.includes("PROBE private words"), "someone in a conversation can read it");
for (const [name, id] of [["a photo in a private message", privatePhoto?.id], ["an upload not yet published", unpublished?.id]]) {
  for (const [label, who] of [["signed out", undefined], ["by another person", attacker]]) {
    const whole = await ask(`/media/${id}`, { who });
    const small = await ask(`/media/${id}/small`, { who });
    check("access", whole.status === 404 && small.status === 404, `${name} cannot be opened ${label}`, `file ${whole.status}, small picture ${small.status}`);
  }
}
check("controls", (await ask(`/media/${privatePhoto?.id}`, { who: other })).status === 200, "the other person in the conversation can open its photo");

const friendsOnly = await insert("Story", { authorId: source.id, text: "PROBE close friends only", closeFriends: true, expiresAt: new Date(Date.now() + 3_600_000) });
const storyPage = await ask(`/stories/${source.username}`, { who: attacker });
check("access", !storyPage.text.includes("PROBE close friends only"), "a story for close friends is not shown to others", `status ${storyPage.status}`);
const storyPicture = (await upload(source, picture, "image/jpeg", "story.jpg")).sent;
await insert("Story", { authorId: source.id, mediaId: storyPicture?.id, expiresAt: new Date(Date.now() + 3_600_000) });
await insert("Follow", { followerId: control.id, userId: source.id });
check("access", (await ask(`/media/${storyPicture?.id}`, { who: control })).status === 200, "the picture of a story opens for someone who may see the story");
check("access", (await ask(`/media/${storyPicture?.id}`, { who: attacker })).status === 404, "the picture of a story stays closed to someone who may not");
const friendPicture = (await upload(source, picture, "image/jpeg", "friends.jpg")).sent;
await insert("Story", { authorId: source.id, mediaId: friendPicture?.id, closeFriends: true, expiresAt: new Date(Date.now() + 3_600_000) });
check("access", (await ask(`/media/${friendPicture?.id}`, { who: control })).status === 404, "the picture of a story for close friends stays closed to a follower who is not one");
const coverPicture = (await upload(source, picture, "image/jpeg", "cover.jpg")).sent;
await db.query(`UPDATE "User" SET "coverId" = $1 WHERE id = $2`, [coverPicture?.id, source.id]);
check("access", (await ask(`/media/${coverPicture?.id}`, { who: attacker })).status === 200, "someone's cover picture opens for other people");

for (const [name, url] of [["a post's evidence file", `/post/${open}/evidence`], ["a post's insights", `/post/${open}/insights`], ["editing a post", `/post/${open}/edit`]]) {
  const answer = await ask(url, { who: attacker });
  check("access", answer.status !== 200, `${name} is closed to anyone else`, `status ${answer.status} ${answer.headers.get("location") ?? ""}`);
}
check("controls", (await ask(`/post/${open}/evidence`, { who: control })).status === 200, "a reporter can have their own evidence file");
// (/verify answers everyone, with a line saying it is for verifiers: what must not be there is its queue)
for (const [url, inside] of [["/moderation", /<h1/i], ["/verify", /id="appeals-title"/], ["/feedback/inbox", /<h1/i]]) {
  const answer = await ask(url, { who: attacker });
  check("access", answer.status !== 200 || !inside.test(answer.text), `${url} is closed to an ordinary person`, `status ${answer.status} ${answer.headers.get("location") ?? ""}`);
}
const asMod = await ask(`/post/${anon}`, { who: moderator });
say("access", "NOTE", "what a moderator sees of an anonymous post", names(asMod.text) ? "the author's name, on the post's page" : "no name, on the post's page");
check("access", (await ask("/api/account/export")).status === 401, "the data export needs a sign-in");
const mine = await ask("/api/account/export", { who: attacker });
check("access", !names(mine.text) || !mine.text.includes(source.email), "someone's data export holds nothing of anyone else's account", `status ${mine.status}, ${mine.bytes.length} bytes`);
const pin = await ask(`/api/posts/${open}/pin-comment`, { who: attacker, ...json({ commentId: "x" }) });
check("access", pin.status >= 400, "pinning a comment on someone else's post is refused", `status ${pin.status}`);
const story = await ask(`/api/stories/${friendsOnly.id}`, { who: attacker, method: "DELETE" });
check("access", story.status >= 400, "deleting someone else's story is refused", `status ${story.status}`);
const postAs = await ask("/api/posts", { who: attacker, ...json({ clientId: randomUUID(), post: { type: "REPORT", headline: "PROBE as an outlet", body: "Written for an outlet.", team: control.username } }) });
check("access", postAs.status !== 201, "nobody can post in an outlet's name without being on its team", `status ${postAs.status}`);
for (const [name, value] of [["a made-up sign-in", randomBytes(24).toString("hex")], ["an empty sign-in", ""]]) {
  const answer = await ask("/settings", { cookie: `${COOKIE}=${value}` });
  check("sign-in", answer.status !== 200, `${name} does not open Settings`, `status ${answer.status}`);
}
const ended = randomBytes(24).toString("hex");
await insert("Session", { sessionToken: ended, userId: attacker.id, expires: new Date(Date.now() - 1000) });
check("sign-in", (await ask("/settings", { cookie: `${COOKIE}=${ended}` })).status !== 200, "a sign-in past its time does not open Settings");
const leaving = randomBytes(24).toString("hex");
await insert("Session", { sessionToken: leaving, userId: attacker.id, expires: new Date(Date.now() + 86_400_000) });
const csrf = await ask("/api/auth/csrf", { cookie: `${COOKIE}=${leaving}` });
const csrfCookie = (csrf.headers.getSetCookie?.() ?? []).map((line) => line.split(";")[0]).join("; ");
await ask("/api/auth/signout", { method: "POST", body: new URLSearchParams({ csrfToken: JSON.parse(csrf.text).csrfToken, callbackUrl: "/" }), headers: { "content-type": "application/x-www-form-urlencoded" }, cookie: `${COOKIE}=${leaving}; ${csrfCookie}` });
check("sign-in", (await ask("/settings", { cookie: `${COOKIE}=${leaving}` })).status !== 200, "signing out really ends the sign-in on the server");

// ---------------------------------------------------------------- 5. words that try to be code
const MARK = "prbx1337";
const REFLECT = `"><script>alert('${MARK}')</script><img src=x onerror=alert('${MARK}')>`;
for (const url of [`/search?q=${encodeURIComponent(REFLECT)}`, `/signin?error=${encodeURIComponent(REFLECT)}`, `/signin?callbackUrl=${encodeURIComponent(REFLECT)}`, `/tag/${encodeURIComponent(REFLECT)}`, `/discover/${encodeURIComponent(REFLECT)}`, `/welcome?next=${encodeURIComponent(REFLECT)}`, `/messages?q=${encodeURIComponent(REFLECT)}`]) {
  const { status, text } = await ask(url, { who: attacker });
  check("injection", !/<script>alert\('prbx1337'\)|<img src=x onerror/i.test(text), `what is typed into an address is not run: ${url.slice(0, 34)}...`, `status ${status}`);
}
const storedBody = `<img src=x onerror=alert('${MARK}')> <script>alert('${MARK}')</script> [link](javascript:alert('${MARK}'))`;
const stored = await publish(attacker, { type: "REPORT", headline: `<script>alert('${MARK}')</script>`, body: storedBody, links: [] });
await db.query(`UPDATE "User" SET "displayName" = $1, bio = $2, website = $3 WHERE id = $4`, [`<img src=x onerror=alert('${MARK}')>`, `<script>alert('${MARK}')</script>`, `https://example.org/"onmouseover="alert('${MARK}')`, other.id]);
const viewed = [await ask(`/post/${stored}`), await ask("/?tab=breaking"), await ask(`/u/${other.username}`)];
for (const page of viewed) check("injection", !/<script>alert\('prbx1337'\)|<img src=x onerror|href="javascript:/i.test(page.text), "what someone writes is shown as words, never run", `status ${page.status}`);
const badLink = await ask("/api/posts", { who: attacker, ...json({ clientId: randomUUID(), post: { type: "REPORT", headline: "PROBE link", body: "A link.", links: [{ url: "javascript:alert(1)" }] } }) });
check("injection", badLink.status !== 201, "a javascript: link is refused", `status ${badLink.status}`);
for (const [name, url] of [["SQL in search", `/search?q=${encodeURIComponent("' OR 1=1; DROP TABLE \"User\"; --")}`], ["SQL in a tag", `/tag/${encodeURIComponent("x' OR '1'='1")}`], ["SQL in a place", `/discover/${encodeURIComponent("x'; SELECT pg_sleep(5);--")}`], ["SQL in a post's address", `/post/${encodeURIComponent("' UNION SELECT 1--")}`]]) {
  const started = Date.now();
  const { status } = await ask(url);
  check("injection", status < 500 && Date.now() - started < 4000, `${name} is taken as plain words`, `status ${status} in ${Date.now() - started} ms`);
}

// ---------------------------------------------------------------- 6. being sent somewhere else
const AWAY = ["https://evil.example/", "//evil.example/", "/\\evil.example/", "/\t/evil.example/", "/\n/evil.example/", "/\r/evil.example/", "///evil.example/", "/.//evil.example/", "/%2f/evil.example/", "/%5cevil.example/", "/%09/evil.example/", " //evil.example/", "javascript:alert(1)"];
// (read as a browser reads it: a browser drops a tab or a line break in an address before it does anything else)
const HERE = new Set(["127.0.0.1", "localhost"]);
for (const [name, build] of [["sign-in, once signed in", (to) => `/signin?callbackUrl=${encodeURIComponent(to)}`], ["Auth.js's own page", (to) => `/api/auth/signin?callbackUrl=${encodeURIComponent(to)}`], ["setting up", (to) => `/welcome?next=${encodeURIComponent(to)}`]]) {
  for (const to of AWAY) {
    const { status, headers } = await ask(build(to), { who: attacker });
    const location = headers.get("location");
    let leaves = false;
    try {
      if (location) leaves = !HERE.has(new URL(location, BASE).hostname) || /^(javascript|data):/i.test(location);
    } catch {
      leaves = false;
    }
    const seen = `status ${status}, location ${location ? JSON.stringify(location.slice(0, 80)) : "none"}`;
    if (status >= 500) say("redirects", "FAIL", `${name} fails on ${JSON.stringify(to)}`, seen);
    else check("redirects", !leaves, `${name} does not send anyone away for ${JSON.stringify(to)}`, seen);
  }
}

// ---------------------------------------------------------------- 7. requests from another site, and forged addresses
for (const [name, url, how] of [["a like", `/api/posts/${open}/like`, { method: "POST" }], ["a save", `/api/posts/${open}/save`, { method: "POST" }], ["a post", "/api/posts", json({})], ["a story", "/api/stories", json({})]]) {
  const answer = await ask(url, { who: attacker, ...how, headers: { ...how.headers, "sec-fetch-site": "cross-site" } });
  check("other sites", answer.status === 403, `${name} from another site is refused`, `status ${answer.status}`);
}
for (const [name, url, method] of [["an upload", "/api/media", "POST"], ["a part of an upload", `/api/media/parts?key=${randomUUID()}&part=0&bytes=1`, "PUT"]]) {
  const answer = await ask(url, { who: attacker, method, body: new FormData(), headers: { "sec-fetch-site": "cross-site" } });
  check("other sites", answer.status === 403, `${name} from another site is refused`, `status ${answer.status}`);
}
const settings = await ask("/settings", { who: attacker });
const action = /\$ACTION_ID_([0-9a-f]{20,})/.exec(settings.text)?.[1] ?? /name="\$ACTION_REF_(\d+)"/.exec(settings.text)?.[1];
if (action) {
  const forged = await ask("/settings", { who: attacker, method: "POST", body: new FormData(), headers: { "next-action": action, origin: "https://evil.example" } });
  check("other sites", forged.status >= 400, "a form sent from another site is refused", `status ${forged.status}`);
} else say("other sites", "NOTE", "no server action was found on Settings to try from another site");

function raw(pathname, headers) {
  const { hostname, port } = new URL(BASE);
  return new Promise((resolve, reject) => {
    const request = http.request({ hostname, port, path: pathname, headers }, (answer) => {
      const parts = [];
      answer.on("data", (part) => parts.push(part));
      answer.on("end", () => resolve({ status: answer.statusCode, headers: answer.headers, text: Buffer.concat(parts).toString("utf8") }));
    });
    request.on("error", reject);
    request.end();
  });
}
for (const [name, headers] of [["a forged Host", { host: "evil.example" }], ["a forged X-Forwarded-Host", { "x-forwarded-host": "evil.example" }]]) {
  const page = await raw("/signin", headers);
  check("other sites", !page.text.includes("evil.example") && !(page.headers.location ?? "").includes("evil.example"), `${name} does not reach the page`, `status ${page.status}`);
}

// ---------------------------------------------------------------- 8. what the server holds, asked for directly
for (const url of ["/.env", "/.env.production.local", "/.git/config", "/.admin-key", "/.dev-mail/", "/package.json", "/prisma/schema.prisma", "/.c2pa/key.pem", "/_next/../.env", "/media/..%2f..%2f.env", "/media/%2e%2e%2f%2e%2e%2fpackage.json", "/fonts/..%2f..%2f.env", "/map/tiles/..%2f/..%2f/.env", "/news/image/..%2f..%2f.env", "/api/auth/providers"]) {
  const { status, text } = await raw(url, {});
  const secret = /DATABASE_URL|AUTH_SECRET|"dependencies"|\[core\]|BEGIN PRIVATE KEY|^generator /m.test(text);
  if (url === "/api/auth/providers") say("files", "NOTE", "the list of sign-in methods is public, as is usual", `status ${status}`);
  else check("files", !secret && (status === 404 || status === 400 || status >= 300), `${url} is not served`, `status ${status}`);
}

// ---------------------------------------------------------------- 9. uploads
const scripted = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert('${MARK}')</script></svg>`);
for (const [name, data, type, file] of [["an SVG with a script in it", scripted, "image/svg+xml", "a.svg"], ["a web page called a photo", Buffer.from(`<!doctype html><script>alert('${MARK}')</script>`), "image/jpeg", "a.jpg"], ["a script called a PDF", Buffer.from(`#!/bin/sh\necho ${MARK}`), "application/pdf", "a.pdf"], ["a program called a video", Buffer.from(`MZ${"\0".repeat(200)}`), "video/mp4", "a.mp4"]]) {
  const { status } = await upload(attacker, data, type, file);
  check("uploads", status !== 201, `${name} is refused`, `status ${status}`);
}
const withGps = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#225588" } }).withExif({ IFD0: { Artist: "PROBE-REALNAME", Make: "PROBE-PHONE" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "51/1 7/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "1/1 59/1 0/1" } }).jpeg().toBuffer();
check("controls", withGps.includes("PROBE-REALNAME"), "the test photo does carry a name and a position");
const photo = (await upload(attacker, withGps, "image/jpeg", "gps.jpg")).sent;
const photoBack = await ask(`/media/${photo?.id}`, { who: attacker });
const photoFacts = await sharp(photoBack.bytes).metadata();
check("uploads", !photoBack.bytes.includes("PROBE") && !photoFacts.exif, "a photo's position, phone and name are removed", `${photoBack.bytes.length} bytes, exif: ${Boolean(photoFacts.exif)}`);

const folder = mkdtempSync(path.join(tmpdir(), "probe-"));
const videoIn = path.join(folder, "in.mp4");
execFileSync(ffmpegPath, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=d=1:s=64x64", "-f", "lavfi", "-i", "sine=d=1", "-shortest", "-pix_fmt", "yuv420p", "-metadata", "title=PROBE-VIDEO-TITLE", "-metadata", "artist=PROBE-REALNAME", "-metadata", "location=+51.1234-001.9876/", "-movflags", "use_metadata_tags", videoIn]);
const video = (await upload(attacker, readFileSync(videoIn), "video/mp4", "in.mp4")).sent;
let videoBack = null;
for (let tries = 0; tries < 40 && video; tries += 1) {
  videoBack = await ask(`/media/${video.id}`, { who: attacker });
  if (videoBack.status === 200) break;
  await new Promise((resolve) => setTimeout(resolve, 1500));
}
if (videoBack?.status === 200) check("uploads", !videoBack.bytes.includes("PROBE") && !videoBack.bytes.includes("51.1234"), "a video's title, name and position are removed", `${videoBack.bytes.length} bytes`);
else say("uploads", "NOTE", "the test video did not finish in time", `status ${videoBack?.status}`);

const documentIn = await PDFDocument.create();
documentIn.addPage([200, 200]);
documentIn.setAuthor("PROBE-INFO-AUTHOR");
documentIn.setTitle("PROBE-INFO-TITLE");
const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>PROBE-XMP-REALNAME</dc:creator></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
documentIn.catalog.set(PDFName.of("Metadata"), documentIn.context.register(documentIn.context.stream(Buffer.from(xmp), { Type: "Metadata", Subtype: "XML" })));
const sentPdf = Buffer.from(await documentIn.save({ useObjectStreams: false }));
check("controls", sentPdf.includes("PROBE-XMP-REALNAME"), "the test PDF does carry a name in its XMP block");
const pdf = (await upload(attacker, sentPdf, "application/pdf", "doc.pdf")).sent;
const pdfBack = await ask(`/media/${pdf?.id}`, { who: attacker });
check("uploads", !pdfBack.bytes.includes("PROBE-INFO"), "a PDF's author and title fields are removed", `${pdfBack.bytes.length} bytes`);
check("uploads", !pdfBack.bytes.includes("PROBE-XMP-REALNAME"), "a PDF's embedded XMP block (which holds the same details) is removed", pdfBack.bytes.includes("PROBE-XMP-REALNAME") ? `still there: "${around(pdfBack.text, "PROBE-XMP-REALNAME", 40)}"` : "");
const served = await ask(`/media/${photo?.id}`, { who: attacker });
check("uploads", /sandbox/.test(served.headers.get("content-security-policy") ?? "") && served.headers.get("x-content-type-options") === "nosniff", "an uploaded file is served so that it cannot run anything", served.headers.get("content-security-policy") ?? "");

// ---------------------------------------------------------------- 10. limits, and the headers every page goes out with
const tries = [];
for (let at = 0; at < 8; at += 1) tries.push((await ask("/api/people/find", { who: attacker, ...json({ fingerprints: ["a".repeat(64)] }) })).status);
check("limits", tries.includes(429), "going through email addresses with Find friends is stopped", tries.join(" "));
const leavesTrace = [];
for (let at = 0; at < 320; at += 1) leavesTrace.push((await ask(`/api/posts/${open}/like`, { who: attacker, method: "POST" })).status);
check("limits", leavesTrace.includes(429), "pressing like over and over meets a limit", [...new Set(leavesTrace)].join(" "));
const home = await ask("/");
const header = (name) => home.headers.get(name);
check("headers", header("x-frame-options") === "DENY", "the site cannot be shown inside another site's frame");
check("headers", header("x-content-type-options") === "nosniff", "browsers are told not to guess what a file is");
check("headers", Boolean(header("referrer-policy")), "what a browser says about where it came from is limited", header("referrer-policy") ?? "");
check("headers", Boolean(header("content-security-policy")), "a Content-Security-Policy limits what a page may run or load (the second line of defence against injected code)", header("content-security-policy") ?? "none sent");
check("headers", !header("x-powered-by"), "the site does not say what it is built with", header("x-powered-by") ?? "");
const privatePage = await ask("/settings", { who: attacker });
check("headers", /no-store/.test(privatePage.headers.get("cache-control") ?? ""), "a signed-in page is not kept by caches", privatePage.headers.get("cache-control") ?? "");
const takenDown = (await ask(`/media/${photo?.id}`, { who: attacker })).headers.get("cache-control");
const published = await publish(attacker, { type: "FOOTAGE", body: "A photo for the test.", mediaIds: photo ? [photo.id] : [] }).catch(() => null);
const publicFile = published ? await ask(`/media/${photo?.id}`) : null;
check("headers", /max-age=\d{1,3}\b/.test(publicFile?.headers.get("cache-control") ?? "") && !/immutable/.test(publicFile?.headers.get("cache-control") ?? ""), "a file taken down does not live on in caches", `before publishing: ${takenDown}; once published: ${publicFile?.headers.get("cache-control")}`);

// ---------------------------------------------------------------- 11. the policy, in a real browser, on the production build
const browser = await chromium.launch();
const context = await browser.newContext({ baseURL: BASE });
await context.addCookies([{ name: COOKIE, value: control.token, url: BASE }]);
const tab = await context.newPage();
const refused = [];
tab.on("console", (message) => {
  if (/content security policy|refused to (load|execute|connect|apply|frame)/i.test(message.text())) refused.push(`${tab.url()}: ${message.text().slice(0, 170)}`);
});
for (const url of ["/?tab=breaking", "/?tab=nearby", "/discover", `/discover/${place.slug}`, `/post/${open}`, "/new", "/capture", "/inbox", "/you", "/settings", "/saved", "/search?q=bridge", "/clips", "/signin", "/no/such/page"]) {
  await tab.goto(url, { waitUntil: "networkidle", timeout: 30_000 }).catch(() => undefined);
}
check("headers", refused.length === 0, "nothing of the app's own is refused by the policy, on fifteen screens", refused.slice(0, 4).join(" | "));
await tab.goto("/", { waitUntil: "networkidle" });
const alive = await tab.evaluate(() => Object.keys(document.querySelector("nav") ?? {}).some((key) => key.startsWith("__react")));
check("headers", alive, "the app's own scripts run under the policy (React took over the page)");
// (what an injection is: words that reach the page as it is sent, without the page's mark. The same page without the
// policy shows the test can see it work)
const planting = (keepPolicy) => async (route) => {
  const answer = await route.fetch();
  const body = (await answer.text()).replace("</head>", "<script>window.__planted = 1</script></head>").replace("</body>", `<img src="/x" onerror="window.__plantedToo = 1"></body>`);
  const headers = { ...answer.headers() };
  if (!keepPolicy) delete headers["content-security-policy"];
  await route.fulfill({ response: answer, body, headers });
};
// (with the app's service worker kept out: what it carries does not pass through here)
const plain = await (await browser.newContext({ baseURL: BASE, serviceWorkers: "block" })).newPage();
const plantedIn = async (words, keepPolicy) => {
  await plain.route((url) => url.pathname === "/search" && url.searchParams.get("q") === words, planting(keepPolicy));
  await plain.goto(`/search?q=${words}`, { waitUntil: "networkidle" });
  await plain.waitForTimeout(500);
  return plain.evaluate(() => [window.__planted === 1, window.__plantedToo === 1]);
};
const blocked = await plantedIn("planted", true);
const open_ = await plantedIn("unguarded", false);
check("controls", open_[0] && open_[1], "without the policy, a planted script and a planted onerror do run (so the check below can see one)", open_.join(" "));
check("headers", !blocked[0], "a script planted in a page does not run", String(blocked[0]));
check("headers", !blocked[1], "a planted picture's onerror does not run", String(blocked[1]));
await tab.evaluate(() => localStorage.setItem("prosophic.theme", "dark"));
await tab.goto("/no/such/page", { waitUntil: "networkidle" });
check("headers", (await tab.evaluate(() => document.documentElement.dataset.theme)) === "dark", "a dead link still gets the start-up script (and with it the app lock), under the policy");
await browser.close();

const optimiser = await ask("/_next/image?url=%2Flogo.png&w=64&q=75");
say("headers", "NOTE", "the image optimiser (the door of the Next.js advisory GHSA-2464-fhr4-w9xw) answers", `status ${optimiser.status}; sharp ${sharp.versions.sharp}, libvips ${sharp.versions.vips}`);

await db.end();
report();
process.exit(0);
