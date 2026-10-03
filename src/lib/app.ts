// Prosophic as an app: the site installed on a phone or a computer, where it has its own icon and opens in its own
// window (APP.md). What is here is shared by the manifest (app/manifest.ts), "share to Prosophic" from another app,
// and the link between this site and the Android app when there is one.

export const APP_NAME = "Prosophic";
/** The colours a phone shows while the app opens, and around it: the site's cream paper. */
export const APP_BACKGROUND = "#f7f2e7";

/** Query names the manifest's share target sends to /new. Another app's "share" gives a title, some text and
 *  (sometimes) a web address; many give the address inside the text. */
export const SHARE_PARAMS = { title: "title", text: "text", url: "link" } as const;

export function isWebAddress(value: string): boolean {
  if (!value || value.length > 2000) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * The story someone is writing about, from "Discuss this story" on the News page or from another app's share: its
 * address and a title. The address is `link` when that is one, otherwise the first web address in `text`. Null when
 * there is no address. Taken as plain text and nothing more.
 */
export function sharedStory(sent: { link?: string; title?: string; text?: string }): { url: string; title: string } | null {
  const link = (sent.link ?? "").trim();
  const written = /https?:\/\/[^\s<>"']+/i.exec(sent.text ?? "")?.[0] ?? "";
  const inText = written.replace(/[),.;!?]+$/, "");   // (without the full stop that ended the sentence it was in)
  const url = isWebAddress(link) ? link : isWebAddress(inText) ? inText : "";
  if (!url) return null;
  // (a title, or the shared text without its address, or the address itself)
  const words = (sent.title ?? "").trim() || (sent.text ?? "").replace(written, "").replace(/\s+/g, " ").trim();
  return { url, title: words.slice(0, 200) || url };
}

/**
 * What /.well-known/assetlinks.json says: that the Android app (its package name and the fingerprint of the key it is
 * signed with) may open this site's links as the app, with no browser bar. Empty until there is an Android app
 * (ANDROID_APP_PACKAGE and ANDROID_APP_SHA256, the latter one or more fingerprints separated by commas).
 */
export function assetLinks(env: NodeJS.ProcessEnv = process.env): unknown[] {
  const packageName = (env.ANDROID_APP_PACKAGE ?? "").trim();
  const fingerprints = (env.ANDROID_APP_SHA256 ?? "")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter((value) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(value));
  if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(packageName) || fingerprints.length === 0) return [];
  return [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: packageName, sha256_cert_fingerprints: fingerprints } }];
}
