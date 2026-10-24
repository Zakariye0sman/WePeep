// Who holds the database, read from its address (DATABASE_URL): Supabase, once the owner has given the site its
// address there (23 October 2026: docs/running/database.md), with the country of the region it is in; or nobody but
// the person who runs Prosophic, on this computer. The Privacy Policy follows it, so moving the data moves what it says.
// Server-side only (the address holds the password).

/** The countries of the regions Supabase runs in (its pooler's address names the region: aws-0-us-east-1...). */
const COUNTRY_OF_REGION: Record<string, string> = {
  "us-east-1": "the United States",
  "us-east-2": "the United States",
  "us-west-1": "the United States",
  "us-west-2": "the United States",
  "ca-central-1": "Canada",
  "sa-east-1": "Brazil",
  "eu-west-1": "Ireland",
  "eu-west-2": "the United Kingdom",
  "eu-west-3": "France",
  "eu-central-1": "Germany",
  "eu-central-2": "Switzerland",
  "eu-north-1": "Sweden",
  "ap-south-1": "India",
  "ap-southeast-1": "Singapore",
  "ap-southeast-2": "Australia",
  "ap-northeast-1": "Japan",
  "ap-northeast-2": "South Korea",
};

export type DatabaseHolder = { company: "Supabase"; region: string | null; country: string | null };

/** Supabase, when the database's address is Supabase's (with its region and country, when the address says them); else null. */
export function databaseHolder(url = process.env.DATABASE_URL ?? ""): DatabaseHolder | null {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return null;
  }
  if (!/(^|\.)supabase\.(com|co)$/.test(host)) return null;
  const region = /^aws-\d+-([a-z]+-[a-z]+-\d+)\./.exec(host)?.[1] ?? null;
  return { company: "Supabase", region, country: region ? (COUNTRY_OF_REGION[region] ?? null) : null };
}
