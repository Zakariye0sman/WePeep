// The general editorial lean of a news outlet -- what the News page sorts its three columns by.
//
// A rating here describes the OUTLET as a whole, on the five-step scale media-bias reviewers commonly publish (left,
// lean left, center, lean right, right). It is never a judgment of a single article, of its accuracy, or of anyone who
// shares it. The table is Prosophic's own, compiled from such widely published ratings, and is meant to be edited: an
// outlet missing from it is shown as not rated rather than guessed at.
//
// Outlets are matched by web address ("www." and other subdomains ignored), since a name is spelled many ways.

export type Lean = "left" | "lean_left" | "center" | "lean_right" | "right";
export type Column = "left" | "center" | "right";

/** ("Unbiased" is what the page calls an outlet rated center: not consistently to either side.) */
export const LEAN_LABELS: Record<Lean, string> = { left: "Left", lean_left: "Leans left", center: "Unbiased", lean_right: "Leans right", right: "Right" };
/** The page's three columns, and which ratings fall in each. */
export const COLUMNS: readonly Column[] = ["left", "center", "right"];
export const COLUMN_OF: Record<Lean, Column> = { left: "left", lean_left: "left", center: "center", lean_right: "right", right: "right" };
export const COLUMN_LABELS: Record<Column, string> = { left: "Left", center: "Unbiased", right: "Right" };

const OUTLETS: Record<Lean, string[]> = {
  left: [
    "alternet.org", "democracynow.org", "huffpost.com", "jacobin.com", "motherjones.com", "msnbc.com", "newyorker.com",
    "rawstory.com", "salon.com", "slate.com", "theatlantic.com", "thedailybeast.com", "theintercept.com",
    "thenation.com", "vox.com",
  ],
  lean_left: [
    "abcnews.com", "abcnews.go.com", "apnews.com", "axios.com", "bloomberg.com", "businessinsider.com", "cbsnews.com",
    "cnn.com", "economist.com", "independent.co.uk", "inquirer.com", "latimes.com", "nbcnews.com", "npr.org",
    "nytimes.com", "pbs.org", "politico.com", "propublica.org", "theconversation.com", "theguardian.com", "time.com",
    "usatoday.com", "washingtonpost.com", "yahoo.com",
  ],
  center: [
    "bbc.co.uk", "bbc.com", "cnbc.com", "csmonitor.com", "forbes.com", "fortune.com", "ft.com", "marketwatch.com",
    "newsnationnow.com", "newsweek.com", "reuters.com", "thehill.com", "upi.com", "wsj.com",
  ],
  lean_right: [
    "foxbusiness.com", "justthenews.com", "nationalreview.com", "nypost.com", "reason.com", "telegraph.co.uk",
    "thedispatch.com", "theepochtimes.com", "thefp.com", "washingtonexaminer.com", "washingtontimes.com",
  ],
  right: [
    "breitbart.com", "dailycaller.com", "dailymail.co.uk", "dailysignal.com", "dailywire.com", "foxnews.com",
    "freebeacon.com", "newsmax.com", "oann.com", "redstate.com", "spectator.org", "theamericanconservative.com",
    "theblaze.com", "thefederalist.com", "townhall.com", "westernjournal.com",
  ],
};

export const LEAN_BY_DOMAIN: ReadonlyMap<string, Lean> = new Map(
  (Object.entries(OUTLETS) as [Lean, string[]][]).flatMap(([lean, domains]) => domains.map((domain) => [domain, lean] as const)),
);

/** The host of a web address, lower-cased and without "www." ("" if it has none). */
export function domainOf(url: string): string {
  try {
    const host = new URL(url.includes("://") ? url : `https://${url}`).hostname.toLowerCase().replace(/\.$/, "");
    return host.startsWith("www.") ? host.slice(4) : host;
  } catch {
    return "";
  }
}

/**
 * The outlet's rating, from its own address or (failing that) the article's; null if it is not in the table. A
 * subdomain counts as its outlet ("edition.cnn.com" is CNN); a different site that merely ends the same does not.
 */
export function leanOf(sourceUrl: string, articleUrl = ""): Lean | null {
  for (const url of [sourceUrl, articleUrl]) {
    let host = domainOf(url || "");
    while (host) {
      const lean = LEAN_BY_DOMAIN.get(host);
      if (lean) return lean;
      const dot = host.indexOf(".");
      host = dot < 0 ? "" : host.slice(dot + 1);
    }
  }
  return null;
}
