// The admin portal's own small web server (no framework), on this computer only. Who may use it: security.ts. What
// its pages read: data.ts. The pages: pages.ts. Started by start.ts (`npm run admin`).
//
// What it does goes through the same code as the site's own moderation (src/lib/moderation/index.ts and the rest), so a
// decision made here is recorded, made public and told to the people it concerns exactly as one made on the site.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";

import { deleteAccount } from "@/lib/accounts/deletion";
import { db } from "@/lib/db";
import { FeedbackError, feedbackInbox, handleFeedback } from "@/lib/site/feedback";
import { FlagError, resolveFlag, restorePost, takeDown } from "@/lib/moderation";
import { getStorage } from "@/lib/storage";
import { setVerified } from "@/lib/accounts/verified";
import { AuthorityRequestError, decideRequest, recordRequest, requestCounts, requestsPublished } from "@/lib/site/authority-requests";

import * as data from "./data";
import { type Flash, type Frame, lockedPage, page, STYLE } from "./html";
import * as pages from "./pages";
import { COOKIE, cookieFrom, formToken, hostAllowed, loadKey, originAllowed, same, sessionToken } from "./security";

export const PORT = Number(process.env.ADMIN_PORT) || 3300;
const FORM_MAX_BYTES = 64 * 1024;
const ROLE_WORD = { USER: "a member", MODERATOR: "a moderator", ADMIN: "an administrator" } as const;

/** The feedback as the portal lists it. */
export type FeedbackRows = NonNullable<Awaited<ReturnType<typeof feedbackInbox>>>;

/** Something asked of the portal that cannot be done, said in a sentence for the person who asked. */
class PortalError extends Error {}

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  // (no script at all, from anywhere: the portal has none, so nothing written into one of its pages could run)
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

function send(response: ServerResponse, status: number, body: string | Buffer, type: string, extra: Record<string, string | number> = {}): void {
  response.writeHead(status, { ...HEADERS, "Content-Type": type, ...extra });
  response.end(body);
}

function redirect(response: ServerResponse, to: string): void {
  response.writeHead(303, { ...HEADERS, Location: to });
  response.end();
}

/** An address of the portal, with what happened said at the top of the page it leads to. */
function withFlash(to: string, said: { done?: string; error?: string }): string {
  const url = new URL(to, "http://portal");
  if (said.done) url.searchParams.set("done", said.done);
  if (said.error) url.searchParams.set("error", said.error);
  return `${url.pathname}${url.search}`;
}

async function readForm(request: IncomingMessage): Promise<URLSearchParams> {
  if (!(request.headers["content-type"] ?? "").startsWith("application/x-www-form-urlencoded")) throw new PortalError("That form could not be read.");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > FORM_MAX_BYTES) throw new PortalError("That form is too long.");
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

/** A file from the uploads, if the portal may show it (data.shownMedia), in pieces when a video player asks for them. */
async function sendMedia(request: IncomingMessage, response: ServerResponse, id: string): Promise<void> {
  const asset = await data.shownMedia(id);
  const file = asset ? await getStorage().get(asset.storageKey).catch(() => null) : null;
  if (!asset || !file) return send(response, 404, "Not here.", "text/plain; charset=utf-8");
  const type = /^(image|video)\/[\w.+-]+$/.test(asset.mimeType) ? asset.mimeType : "application/octet-stream";
  const headers = { "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "Content-Security-Policy": "default-src 'none'; sandbox" };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, file.length - Number(range[2]));
    const end = Math.min(range[1] && range[2] ? Number(range[2]) : file.length - 1, file.length - 1);
    if (start >= file.length || end < start) return send(response, 416, "", type, { ...headers, "Content-Range": `bytes */${file.length}` });
    return send(response, 206, file.subarray(start, end + 1), type, { ...headers, "Content-Range": `bytes ${start}-${end}/${file.length}`, "Content-Length": end - start + 1 });
  }
  send(response, 200, file, type, { ...headers, "Content-Length": file.length });
}

export function createPortal({ port, key }: { port: number; key: string }): Server {
  const session = sessionToken(key);
  const token = formToken(key);
  const site = process.env.AUTH_URL && /^https?:\/\//.test(process.env.AUTH_URL) ? process.env.AUTH_URL.replace(/\/$/, "") : null;
  const database = data.databaseName();
  const logo = readFile(path.join(process.cwd(), "public", "logo.png")).catch(() => null);

  async function render(response: ServerResponse, url: URL, shown: { title: string; at: string; body: pages.Body["body"] }, status = 200): Promise<void> {
    const [counts, admin] = await Promise.all([data.waiting(), data.actingAdmin()]);
    const done = url.searchParams.get("done");
    const error = url.searchParams.get("error");
    let flash: Flash = error ? { tone: "error", text: error.slice(0, 400) } : done ? { tone: "done", text: done.slice(0, 400) } : null;
    if (!admin && !flash) flash = { tone: "error", text: "There is no administrator account to act as, so nothing can be decided here yet. Make yours one: npm run account:role -- <your username> ADMIN" };
    const frame: Frame = { title: shown.title, at: shown.at, flash, ...counts, actingAs: admin?.username ?? null, database };
    send(response, status, page(frame, shown.body), "text/html; charset=utf-8");
  }

  async function show(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    const at = url.pathname;
    let found: RegExpExecArray | null;
    if (at === "/") return render(response, url, pages.overviewPage(await data.overview(), await data.system()));
    if (at === "/flags") {
      const which = url.searchParams.get("show") === "decided" ? "decided" : "open";
      return render(response, url, pages.flagsPage(await data.flags(which), which, token));
    }
    if (at === "/posts") {
      const asked = url.searchParams.get("show");
      const which: data.PostShow = asked === "replies" || asked === "clips" || asked === "down" ? asked : "posts";
      const query = url.searchParams.get("q") ?? "";
      return render(response, url, pages.postsPage(await data.posts(which, query), which, query));
    }
    if ((found = /^\/posts\/([\w-]{1,64})$/.exec(at))) {
      const post = await data.post(found[1]);
      return post ? render(response, url, pages.postPage(post, token, site)) : render(response, url, pages.notFoundPage(), 404);
    }
    if (at === "/people") {
      const query = url.searchParams.get("q") ?? "";
      return render(response, url, pages.peoplePage(await data.people(query), query));
    }
    if ((found = /^\/people\/([\w-]{1,64})$/.exec(at))) {
      const [detail, admin] = await Promise.all([data.personDetail(found[1]), data.actingAdmin()]);
      return detail ? render(response, url, pages.personPage(detail, token, admin?.id === detail.user.id)) : render(response, url, pages.notFoundPage(), 404);
    }
    if (at === "/feedback") {
      const which = url.searchParams.get("show") === "done" ? "done" : "new";
      const list = (await feedbackInbox(await data.actingAdmin(), which)) ?? [];
      return render(response, url, pages.feedbackPage(list, which, token));
    }
    if (at === "/requests") return render(response, url, pages.requestsPage(await data.authorityRequests(), await requestCounts(null), token, requestsPublished()));
    if ((found = /^\/media\/([\w-]{1,64})$/.exec(at))) return sendMedia(request, response, found[1]);
    return render(response, url, pages.notFoundPage(), 404);
  }

  async function act(response: ServerResponse, url: URL, form: URLSearchParams): Promise<void> {
    const at = url.pathname;
    let found: RegExpExecArray | null;
    let back = "/";
    try {
      const admin = await data.actingAdmin();
      if (!admin) throw new PortalError("There is no administrator account to act as. Make yours one first: npm run account:role -- <your username> ADMIN");
      if ((found = /^\/flags\/([\w-]{1,64})\/decide$/.exec(at))) {
        back = "/flags";
        const decision = form.get("decision");
        if (decision !== "uphold" && decision !== "reject") throw new PortalError("Choose Uphold or Not upheld.");
        await resolveFlag(admin, { flagId: found[1], upheld: decision === "uphold", resolution: form.get("resolution") ?? "" });
        console.log(`[admin] flag ${found[1]}: ${decision === "uphold" ? "upheld" : "not upheld"}`);
        return redirect(response, withFlash(back, { done: decision === "uphold" ? "Upheld. The people it concerns have been told." : "Not upheld. The person who raised it has been told." }));
      }
      if ((found = /^\/posts\/([\w-]{1,64})\/take-down$/.exec(at))) {
        back = `/posts/${found[1]}`;
        await takeDown(admin, { postId: found[1], kind: form.get("kind") ?? "", resolution: form.get("resolution") ?? "" });
        console.log(`[admin] post ${found[1]}: taken down`);
        return redirect(response, withFlash(back, { done: "Taken down. Its author has been told." }));
      }
      if ((found = /^\/posts\/([\w-]{1,64})\/restore$/.exec(at))) {
        back = `/posts/${found[1]}`;
        await restorePost(admin, { postId: found[1], resolution: form.get("resolution") ?? "" });
        console.log(`[admin] post ${found[1]}: put back up`);
        return redirect(response, withFlash(back, { done: "Back up. Its author has been told." }));
      }
      if ((found = /^\/people\/([\w-]{1,64})\/role$/.exec(at))) {
        back = `/people/${found[1]}`;
        const role = form.get("role");
        if (role !== "USER" && role !== "MODERATOR" && role !== "ADMIN") throw new PortalError("Choose a role.");
        const person = await db.user.findUnique({ where: { id: found[1] }, select: { role: true } });
        if (!person) throw new PortalError("That account is gone.");
        if (person.role === "ADMIN" && role !== "ADMIN" && (await data.adminCount()) <= 1) throw new PortalError("This is the only administrator. Make someone else one first.");
        await db.user.update({ where: { id: found[1] }, data: { role } });
        console.log(`[admin] account ${found[1]}: now ${role}`);
        return redirect(response, withFlash(back, { done: `Now ${ROLE_WORD[role]}.` }));
      }
      if ((found = /^\/people\/([\w-]{1,64})\/verify$/.exec(at))) {
        back = `/people/${found[1]}`;
        if (!(await db.user.findUnique({ where: { id: found[1] }, select: { id: true } }))) throw new PortalError("That account is no longer there.");
        const said = await setVerified(found[1], form.get("as") ?? "");
        console.log(`[admin] account ${found[1]}: ${said ? `verified as ${said}` : "no check mark"}`);
        return redirect(response, withFlash(back, { done: said ? `Verified as ${said}.` : "No check mark now." }));
      }
      if ((found = /^\/people\/([\w-]{1,64})\/sign-out$/.exec(at))) {
        back = `/people/${found[1]}`;
        const ended = await db.session.deleteMany({ where: { userId: found[1] } });
        console.log(`[admin] account ${found[1]}: signed out everywhere`);
        return redirect(response, withFlash(back, { done: `Signed out everywhere (${ended.count} ${ended.count === 1 ? "session" : "sessions"} ended).` }));
      }
      if ((found = /^\/people\/([\w-]{1,64})\/delete$/.exec(at))) {
        back = `/people/${found[1]}`;
        const person = await db.user.findUnique({ where: { id: found[1] }, select: { id: true, username: true } });
        if (!person) throw new PortalError("That account is gone.");
        if (person.id === admin.id) throw new PortalError("The portal acts as this account, so it cannot delete it.");
        const expected = person.username ?? "delete";
        if ((form.get("confirm") ?? "").trim().toLowerCase().replace(/^@/, "") !== expected) throw new PortalError(`Type ${expected} to confirm.`);
        await deleteAccount(person.id);
        console.log(`[admin] account ${person.id}: deleted`);
        return redirect(response, withFlash("/people", { done: `@${person.username ?? "the account"} and everything they made were deleted.` }));
      }
      if ((found = /^\/feedback\/([\w-]{1,64})$/.exec(at))) {
        back = form.get("show") === "done" ? "/feedback?show=done" : "/feedback";
        const what = form.get("what");
        if (what !== "done" && what !== "reopen" && what !== "delete") throw new PortalError("That could not be done.");
        await handleFeedback(admin, found[1], what);
        return redirect(response, withFlash(back, { done: what === "delete" ? "Deleted." : what === "done" ? "Marked as dealt with." : "Back with the new feedback." }));
      }
      if (at === "/requests") {
        back = "/requests";
        await recordRequest({ receivedOn: form.get("receivedOn"), source: form.get("source"), kind: form.get("kind") });
        console.log("[admin] a request from an authority was written down");
        return redirect(response, withFlash(back, { done: "Written down." }));
      }
      if ((found = /^\/requests\/([\w-]{1,64})$/.exec(at))) {
        back = "/requests";
        await decideRequest(found[1], form.get("outcome"));
        return redirect(response, withFlash(back, { done: "Saved." }));
      }
      return render(response, url, pages.notFoundPage(), 404);
    } catch (error) {
      if (error instanceof PortalError || error instanceof FlagError || error instanceof FeedbackError || error instanceof AuthorityRequestError) return redirect(response, withFlash(back, { error: error.message }));
      throw error;
    }
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!hostAllowed(request.headers.host, port)) return send(response, 421, "This is not the admin portal's address.", "text/plain; charset=utf-8");
    const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
    // (what the locked page needs too)
    if (request.method === "GET" && url.pathname === "/style.css") return send(response, 200, STYLE, "text/css; charset=utf-8");
    if (request.method === "GET" && url.pathname === "/logo.png") {
      const picture = await logo;
      return picture ? send(response, 200, picture, "image/png", { "Cache-Control": "private, max-age=86400" }) : send(response, 404, "", "image/png");
    }
    // the key, once: it becomes a cookie, and leaves the address
    const given = url.searchParams.get("key");
    if (given !== null) {
      if (request.method !== "GET" || !same(given, key)) return send(response, 403, lockedPage(), "text/html; charset=utf-8");
      url.searchParams.delete("key");
      response.writeHead(303, { ...HEADERS, Location: `${url.pathname}${url.search}`, "Set-Cookie": `${COOKIE}=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` });
      return void response.end();
    }
    if (!same(cookieFrom(request.headers.cookie, COOKIE), session)) return send(response, 403, lockedPage(), "text/html; charset=utf-8");
    if (request.method === "POST") {
      if (!originAllowed(request.headers.origin, port)) return send(response, 403, "Forms are taken only from the portal's own pages.", "text/plain; charset=utf-8");
      let form: URLSearchParams;
      try {
        form = await readForm(request);
      } catch (error) {
        if (error instanceof PortalError) return send(response, 400, error.message, "text/plain; charset=utf-8");
        throw error;
      }
      if (!same(form.get("token"), token)) return send(response, 403, "Forms are taken only from the portal's own pages.", "text/plain; charset=utf-8");
      return act(response, url, form);
    }
    if (request.method !== "GET" && request.method !== "HEAD") return send(response, 405, "", "text/plain; charset=utf-8");
    return show(request, response, url);
  }

  return createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      console.error("[admin]", error);
      if (!response.headersSent) send(response, 500, "Something went wrong: the window the portal runs in says what.", "text/plain; charset=utf-8");
      else response.end();
    });
  });
}

/** Starts the portal on this computer and says where to open it. */
export async function startPortal(): Promise<void> {
  if (!(await data.databaseAnswers())) {
    console.log(`The database at ${data.databaseName()} does not answer: the portal works on the live site's (DATABASE_URL in .env.production.local), which must be running.`);
    process.exitCode = 1;
    return;
  }
  const key = loadKey();
  const link = `http://127.0.0.1:${PORT}/?key=${key}`;
  const server = createPortal({ port: PORT, key });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(PORT, "127.0.0.1", () => resolve());
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
    console.log(`The admin portal is already open (or something else uses port ${PORT}). Its link: ${link}`);
    process.exitCode = 1;
    return;
  }
  const admin = await data.actingAdmin();
  console.log("");
  console.log("  WePeop admin portal");
  console.log(`  Working on: ${data.databaseName()}`);
  console.log(admin ? `  Acting as:  @${admin.username ?? "(no username yet)"}` : "  There is no administrator account yet. Make yours one:  npm run account:role -- <your username> ADMIN");
  console.log("");
  console.log(`  Open:  ${link}`);
  console.log("");
  console.log("  Only this computer can reach it. Close this window, or press Ctrl+C, to stop it.");
  if (process.argv.includes("--open") && process.platform === "win32") spawn("explorer.exe", [link], { detached: true, stdio: "ignore" }).unref();
  const stop = () => {
    server.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
