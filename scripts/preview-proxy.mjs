// A temporary link to the app, for its owner to try on a phone (the owner, 31 October 2026; .github/workflows/preview.yml):
// on GitHub's machine, with the made-up data, at a random address, for an hour. It stands between that address and the
// app, and makes two changes on the way, as scripts/app-preview.mjs does on this computer: each page is marked as the
// app (data-app on <html>, which the installed app sets for itself: src/lib/site/app.ts, APP_BOOT), and whoever opens it
// is the made-up person signed in (scripts/e2e-server.mjs, E2E_PUBLIC_URL), so that no email is needed.
import http from "node:http";

const APP = { host: "127.0.0.1", port: Number(process.env.E2E_PORT ?? 3100) };
const PORT = Number(process.env.PREVIEW_PORT) || 3400;
const SESSION = process.env.PREVIEW_SESSION ?? "";
const PUBLIC = new URL(process.env.E2E_PUBLIC_URL ?? `http://localhost:${PORT}`);

const server = http.createServer((request, response) => {
  const cookie = [request.headers.cookie, `__Secure-authjs.session-token=${SESSION}`, `authjs.session-token=${SESSION}`].filter(Boolean).join("; ");
  const headers = { ...request.headers, cookie, "accept-encoding": "identity", "x-forwarded-host": PUBLIC.host, "x-forwarded-proto": PUBLIC.protocol.replace(":", "") };
  const upstream = http.request({ ...APP, method: request.method, path: request.url, headers }, (answer) => {
    const sent = { ...answer.headers };
    if (!String(sent["content-type"] ?? "").startsWith("text/html")) {
      response.writeHead(answer.statusCode ?? 502, sent);
      answer.pipe(response);
      return;
    }
    // (a page: <html> marked as the installed app marks it, in the first part of the page as it arrives)
    delete sent["content-length"];
    response.writeHead(answer.statusCode ?? 502, sent);
    let marked = false;
    let held = "";
    answer.setEncoding("utf8");
    answer.on("data", (part) => {
      if (marked) return void response.write(part);
      held += part;
      const at = held.indexOf("<html");
      if (at === -1 && held.length < 8192) return;
      marked = true;
      response.write(at === -1 ? held : `${held.slice(0, at)}<html data-app="1"${held.slice(at + "<html".length)}`);
      held = "";
    });
    answer.on("end", () => {
      if (held) response.write(held);
      response.end();
    });
  });
  upstream.on("error", () => {
    if (!response.headersSent) response.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    response.end("The app is still starting. Try again in a moment.");
  });
  request.pipe(upstream);
});
server.listen(PORT, "127.0.0.1", () => console.log(`Preview on ${PORT}`));
