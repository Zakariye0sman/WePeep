// Reading an evidence link safely: what this server will and will not fetch. The pages are served from this machine
// by the test itself; nothing here reaches the internet.
import http from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { fetchPageText, isPrivateAddress, MAX_TEXT, NotFetchable, textOf, type FetchPolicy } from "@/lib/factcheck/retrieve";

describe("which addresses are private", () => {
  it.each(["127.0.0.1", "10.4.5.6", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fd12:3456::1", "::ffff:10.0.0.1", "not-an-address"])(
    "%s is",
    (address) => expect(isPrivateAddress(address)).toBe(true),
  );
  it.each(["93.184.216.34", "172.32.0.1", "8.8.8.8", "192.0.66.32", "198.51.99.1", "2606:2800:220:1::1", "64:ff9b::93.184.216.34", "64:ff9b::5db8:d822", "::ffff:93.184.216.34"])(
    "%s is not",
    (address) => expect(isPrivateAddress(address)).toBe(false),
  );
  it.each(["192.0.0.8", "192.0.2.1", "198.51.100.7", "203.0.113.9", "64:ff9b::127.0.0.1", "64:ff9b::7f00:1", "64:ff9b::a9fe:a9fe", "::ffff:7f00:1", "::ffff:192.168.1.1", "2001:db8::1", "::127.0.0.1", "1::2::3"])(
    "%s, which carries a private address or is not a usable one, is",
    (address) => expect(isPrivateAddress(address)).toBe(true),
  );
});

describe("what is refused before any connection is made", () => {
  it.each([
    ["a file", "file:///etc/passwd"],
    ["another scheme", "gopher://example.org/"],
    ["this machine by number", "http://127.0.0.1/"],
    ["this machine by number, written as one integer", "http://2130706433/"],
    ["this machine over IPv6", "http://[::1]/"],
    ["the private network", "http://192.168.0.10/admin"],
    ["a cloud metadata service", "http://169.254.169.254/latest/meta-data/"],
    ["an unusual port", "http://example.org:8080/"],
    ["an address carrying a login", "http://user:secret@example.org/"],
    ["something that is not an address", "not a link"],
  ])("%s", async (_what, address) => {
    await expect(fetchPageText(address)).rejects.toBeInstanceOf(NotFetchable);
  });

  it("this machine by name", async () => {
    await expect(fetchPageText("http://localhost/")).rejects.toBeInstanceOf(NotFetchable);
  });
});

describe("the text of a page", () => {
  it("is its words, without scripts, styles or markup", () => {
    const page = textOf(
      "<html><head><title>Bridge &amp; road notices</title><style>p{color:red}</style></head><body><script>steal()</script><h1>Notice 114</h1><p>The bridge is closed&nbsp;until further notice.</p><!-- hidden --></body></html>",
    );
    expect(page.title).toBe("Bridge & road notices");
    expect(page.text).toBe("Notice 114 The bridge is closed until further notice.");
  });
});

describe("fetching from a server", () => {
  let server: http.Server;
  let base: string;
  // (only for these tests: this machine is allowed, any port)
  const local: FetchPolicy = { address: (address) => address === "127.0.0.1", anyPort: true };

  beforeAll(async () => {
    server = http.createServer((request, response) => {
      const send = (status: number, headers: Record<string, string>, body = "") => {
        response.writeHead(status, headers);
        response.end(body);
      };
      if (request.url === "/notice") return send(200, { "Content-Type": "text/html; charset=utf-8" }, "<title>Notice</title><p>Closed since Monday.</p>");
      if (request.url === "/moved") return send(302, { Location: "/notice" });
      if (request.url === "/to-private") return send(302, { Location: "http://10.0.0.5/secret" });
      if (request.url === "/loop") return send(302, { Location: "/loop" });
      if (request.url === "/picture") return send(200, { "Content-Type": "image/png" }, "not text");
      if (request.url === "/long") return send(200, { "Content-Type": "text/plain" }, "word ".repeat(200_000));
      send(404, { "Content-Type": "text/plain" }, "nothing here");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it("reads a page", async () => {
    expect(await fetchPageText(`${base}/notice`, local)).toEqual({ title: "Notice", text: "Closed since Monday." });
  });

  it("follows a redirect to another page", async () => {
    expect((await fetchPageText(`${base}/moved`, local)).text).toBe("Closed since Monday.");
  });

  it("does not follow a redirect to a private address", async () => {
    await expect(fetchPageText(`${base}/to-private`, local)).rejects.toThrow(/not a public web page/);
  });

  it("gives up on a page that redirects for ever", async () => {
    await expect(fetchPageText(`${base}/loop`, local)).rejects.toThrow(/redirects too many times/);
  });

  it("does not read what is not text, or a page that is missing", async () => {
    await expect(fetchPageText(`${base}/picture`, local)).rejects.toThrow(/not a web page of text/);
    await expect(fetchPageText(`${base}/missing`, local)).rejects.toThrow(/404/);
  });

  it("reads only the beginning of a very long page", async () => {
    expect((await fetchPageText(`${base}/long`, local)).text.length).toBeLessThanOrEqual(MAX_TEXT);
  });

  it("refuses the same server under the public-only rule", async () => {
    await expect(fetchPageText(`${base}/notice`)).rejects.toBeInstanceOf(NotFetchable);
  });
});
