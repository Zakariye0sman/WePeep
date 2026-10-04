// What is kept of a file's Content Credentials, and how it is put to a reader. (Reading and signing them is
// provenance.ts; this file has no need of the library, so a page can show credentials on any server.)

export type ProvenanceState =
  /** the signature holds, and the signer is on the list this site trusts */
  | "trusted"
  /** the signature holds and the file is unchanged since; who the signer is has not been checked against a list */
  | "valid"
  /** the file was changed after it was signed, or the signature is not genuine */
  | "invalid";

export type ProvenanceSource = "capture" | "ai" | "partly-ai" | "screen" | "other" | null;

/** What a file's own credentials said, with nothing in it about a person. Stored as JSON on the upload. */
export type Provenance = {
  state: ProvenanceState;
  /** the organisation on the signing certificate, as the file gives it */
  signer: string | null;
  /** the device or program that made the file */
  generator: string | null;
  /** what the file says it is: a capture, made by AI, and so on */
  source: ProvenanceSource;
  /** what its history says was done to it (created, edited, cropped...), oldest first */
  actions: string[];
  signedAt: string | null;
};

const STATES: readonly unknown[] = ["trusted", "valid", "invalid"];
const SOURCES: readonly unknown[] = ["capture", "ai", "partly-ai", "screen", "other", null];
const textOrNull = (value: unknown): value is string | null => value === null || typeof value === "string";

/** The stored record, if it is in the shape this version writes (so that nothing odd in the database reaches a page). */
export function asProvenance(value: unknown): Provenance | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { state, signer, generator, source, actions, signedAt } = value as Record<string, unknown>;
  if (!STATES.includes(state) || !SOURCES.includes(source) || !textOrNull(signer) || !textOrNull(generator) || !textOrNull(signedAt)) return null;
  if (!Array.isArray(actions) || !actions.every((action) => typeof action === "string")) return null;
  return { state, signer, generator, source, actions, signedAt } as Provenance;
}

/** A sentence or two for readers: what the file's credentials amount to. */
export function describeProvenance(provenance: Provenance): { headline: string; detail: string; tone: "good" | "warn" | "bad" } {
  if (provenance.state === "invalid") {
    return {
      tone: "bad",
      headline: "Its Content Credentials do not hold",
      detail: "This file carried Content Credentials, but it was changed after it was signed, or the signature is not genuine. What they say cannot be relied on.",
    };
  }
  const what =
    provenance.source === "capture" ? "captured"
    : provenance.source === "ai" ? "made with AI"
    : provenance.source === "partly-ai" ? "made partly with AI"
    : provenance.source === "screen" ? "captured from a screen"
    : "made";
  const edited = provenance.actions.some((action) => !["created", "opened", "published"].includes(action));
  const signer = provenance.signer ? `Signed by ${provenance.signer}` : "Signed";
  const trust = provenance.state === "trusted" ? "a signer Prosophic recognises" : "the signer is named by the file itself and has not been checked against a list of recognised signers";
  const ai = provenance.source === "ai" || provenance.source === "partly-ai";
  return {
    tone: ai ? "warn" : "good",
    // (a picture made by AI is said to be so in plain words, without the name of the tool in the way)
    headline: ai ? `Its own Content Credentials say it was ${what}` : `Content Credentials: ${what}${provenance.generator ? ` with ${provenance.generator}` : ""}`,
    detail: `${signer} (${trust}). The signature holds: the file reached Prosophic unchanged since it was signed.${edited ? " Its history records edits before that." : ""}`,
  };
}
