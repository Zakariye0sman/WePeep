// Reading the page behind an evidence link, so the analysis can say what the evidence actually shows.
//
// The address comes from whoever attached the evidence, so it is treated as hostile. This server will only fetch a
// public web page: http or https, on the standard ports, and never an address that is on this machine, on its private
// network, or reserved (that is how a "link" would be used to reach a database, a cloud metadata service, or an admin
// panel that only this server can see). The check is made on the address the connection is actually opened to, and
// again after every redirect. The page is read up to a small limit, as text only.
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

export const MAX_BYTES = 300_000;
export const MAX_TEXT = 6_000;
const TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 3;

export class NotFetchable extends Error {}

/** Is this address somewhere a public web page could never be? (private, loopback, link-local, reserved...) */
export function isPrivateAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) {
    const [a, b] = address.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||        // carrier-grade NAT
      (a === 169 && b === 254) ||                  // link-local, including cloud metadata services
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (kind === 6) {
    const lower = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isPrivateAddress(mapped[1]);
    if (lower === "::" || lower === "::1") return true;
    const first = parseInt(lower.split(":")[0] || "0", 16);
    return (
      (first & 0xfe00) === 0xfc00 ||   // fc00::/7 unique local
      (first & 0xffc0) === 0xfe80 ||   // fe80::/10 link-local
      (first & 0xff00) === 0xff00 ||   // multicast
      lower.startsWith("::ffff:") || lower.startsWith("64:ff9b:") || lower.startsWith("2001:db8:")
    );
  }
  return true;   // not an address at all
}

export type AddressPolicy = (address: string) => boolean;
/** What may be fetched. `anyPort` exists for this project's own tests, which serve pages from a local port. */
export type FetchPolicy = { address: AddressPolicy; anyPort?: boolean };
export const PUBLIC_WEB: FetchPolicy = { address: (address) => !isPrivateAddress(address) };

function checkedUrl(raw: string, policy: FetchPolicy): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new NotFetchable("not a web address");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new NotFetchable("not a web address");
  if (!policy.anyPort && url.port && url.port !== "80" && url.port !== "443") throw new NotFetchable("not on a standard web port");
  if (url.username || url.password) throw new NotFetchable("carries a login");
  const literal = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(literal) && !policy.address(literal)) throw new NotFetchable("that address is not a public web page");
  return url;
}

function requestOnce(url: URL, allowed: AddressPolicy): Promise<{ status: number; location: string | null; contentType: string; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const request = client.request(
      url,
      {
        method: "GET",
        timeout: TIMEOUT_MS,
        headers: { "User-Agent": "ProsophicFactCheck/1.0", Accept: "text/html, text/plain;q=0.9", "Accept-Encoding": "identity" },
        // Every address the name resolves to must be allowed; the connection is then made to one of exactly those.
        lookup(hostname, options, callback) {
          dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
            if (error) return callback(error, "", 4);
            const list = Array.isArray(addresses) ? addresses : [{ address: addresses as unknown as string, family: 4 }];
            if (list.length === 0 || list.some((entry) => !allowed(entry.address))) {
              return callback(new NotFetchable("that address is not a public web page"), "", 4);
            }
            if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
            callback(null, list[0].address, list[0].family);
          });
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            chunks.push(chunk.subarray(0, Math.max(0, chunk.length - (size - MAX_BYTES))));
            response.destroy();   // enough has been read
            return;
          }
          chunks.push(chunk);
        });
        const finish = () =>
          resolve({
            status: response.statusCode ?? 0,
            location: typeof response.headers.location === "string" ? response.headers.location : null,
            contentType: String(response.headers["content-type"] ?? ""),
            body: Buffer.concat(chunks),
          });
        response.on("end", finish);
        response.on("close", finish);
        response.on("error", reject);
      },
    );
    request.on("timeout", () => request.destroy(new NotFetchable("took too long to answer")));
    request.on("error", reject);
    request.end();
  });
}

/** The readable text of an HTML page: its title, then its words, with scripts, styles and markup removed. */
export function textOf(html: string): { title: string | null; text: string } {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const decode = (value: string) =>
    value
      .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|head|title)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return { title: title ? decode(title).slice(0, 300) : null, text: decode(text).slice(0, MAX_TEXT) };
}

/**
 * The text of a public web page, or NotFetchable (with why). The policy decides which addresses may be connected to:
 * public ones only, everywhere except in this project's own tests.
 */
export async function fetchPageText(raw: string, policy: FetchPolicy = PUBLIC_WEB): Promise<{ title: string | null; text: string }> {
  let url = checkedUrl(raw, policy);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response;
    try {
      response = await requestOnce(url, policy.address);
    } catch (error) {
      if (error instanceof NotFetchable) throw error;
      throw new NotFetchable("could not be reached");
    }
    if (response.status >= 300 && response.status < 400 && response.location) {
      url = checkedUrl(new URL(response.location, url).toString(), policy);   // (a redirect is checked like the first address)
      continue;
    }
    if (response.status !== 200) throw new NotFetchable(`answered ${response.status}`);
    if (!/^text\/(html|plain)\b/i.test(response.contentType)) throw new NotFetchable("is not a web page of text");
    const content = response.body.toString("utf8");
    return /^text\/plain/i.test(response.contentType) ? { title: null, text: content.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT) } : textOf(content);
  }
  throw new NotFetchable("redirects too many times");
}
