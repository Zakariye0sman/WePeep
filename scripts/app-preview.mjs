// A look at the app from this computer (the owner, 18 October 2026: "open the mobile app in vscode on the right side
// panel"): http://localhost:3400 shows the live site as the installed app shows it, in VS Code's Simple Browser
// (Ctrl+Shift+P, "Simple Browser: Show") or any browser on this computer. It is a small go-between in front of the live
// site (port 3200): every page is the live site's own, with two changes made on the way, for this computer only. Each
// page is marked as the app (data-app on <html>, which the installed app sets for itself: src/lib/app.ts, APP_BOOT),
// and the header that keeps the site out of other pages' frames is left off, since the Simple Browser shows a page in a
// frame. It answers this computer only, and nothing changes on prosophic.com. Signing in is not offered through it
// (Google sends a sign-in back to prosophic.com).
//
//   npm run app:preview      (Ctrl+C to stop)
import http from "node:http";

const PORT = Number(process.env.APP_PREVIEW_PORT) || 3400;
const LIVE = { host: "127.0.0.1", port: Number(process.env.LIVE_PORT) || 3200 };

const server = http.createServer((request, response) => {
  const upstream = http.request({ ...LIVE, method: request.method, path: request.url, headers: { ...request.headers, "accept-encoding": "identity" } }, (answer) => {
    const headers = { ...answer.headers };
    delete headers["x-frame-options"];
    delete headers["strict-transport-security"];
    if (!String(headers["content-type"] ?? "").startsWith("text/html")) {
      response.writeHead(answer.statusCode ?? 502, headers);
      answer.pipe(response);
      return;
    }
    // (a page: <html> marked as the installed app marks it, in the first part of the page as it arrives)
    delete headers["content-length"];
    response.writeHead(answer.statusCode ?? 502, headers);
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
    response.end("The live site is not answering on this computer just now (it may be restarting). Try again in a moment.");
  });
  request.pipe(upstream);
});

server.listen(PORT, "127.0.0.1", () => console.log(`The app, as the installed app shows it: http://localhost:${PORT}  (Ctrl+C to stop)`));
