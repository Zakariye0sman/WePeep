// The fact-check of one claim, start to finish.
//
//   1. Gather the material: the claim, its post, and what is attached to it. Linked pages are read (safely: see
//      retrieve.ts); posts cited as evidence are read from the database; uploaded files are described, not viewed.
//   2. Ask the configured model for a structured answer (schema.ts), on that material only.
//   3. Check the answer against the material. Anything it names that was not given to it is removed: evidence ids that
//      do not exist, links that are not attached, "quoted" phrases that are not in the text. A rating the attached
//      evidence cannot bear is not applied (the rules in lib/claims/status.ts decide, not the model).
//   4. Store it as a new version; the previous one is kept and marked superseded. Then refresh the badge and the post.
//
// An analysis is stored against a fingerprint of its input, so an unchanged claim is never analysed twice, and one
// made on old evidence is never used for the badge.
import type { Prisma } from "@/generated/prisma/client";
import { inputHash, loadClaim, refreshClaimAndPost, type LoadedClaim } from "@/lib/claims/refresh";
import { deriveStatus, type AttachedEvidence, type EvidenceType, type FactCheckRating } from "@/lib/claims/status";
import { db } from "@/lib/db";
import { clusterByIndependence } from "@/lib/claims/independence";
import { retryPrompt, SYSTEM_PROMPT, userPrompt, type Material, type MaterialItem } from "@/lib/factcheck/prompt";
import { providerFromEnvironment, type Provider } from "@/lib/factcheck/providers";
import { fetchPageText, NotFetchable } from "@/lib/factcheck/retrieve";
import { breakdown as breakdownSchema, LOADEDNESS_LABEL, modelAnswer, type Breakdown, type ModelAnswer } from "@/lib/factcheck/schema";
import { notify } from "@/lib/notifications";
import { hostOf } from "@/lib/site/text";

export type PageReader = (url: string) => Promise<{ title: string | null; text: string }>;

export type FactCheckOptions = {
  /** The AI service to use. Left out: the one in the environment. null: none (nothing runs). */
  provider?: Provider | null;
  /** How a linked page is read. Left out: over the network, public addresses only. */
  readPage?: PageReader;
  now?: () => Date;
};

export type FactCheckOutcome =
  | { outcome: "stored"; factCheckId: string; version: number; rating: FactCheckRating }
  /** An analysis of exactly this evidence already exists. */
  | { outcome: "current"; factCheckId: string }
  | { outcome: "no-provider" }
  | { outcome: "gone" }
  /** Evidence was added while the analysis ran: this one is dropped, and the one queued for the new evidence stands. */
  | { outcome: "changed" };

const MAX_PAGES_READ = 8;
const MAX_CITED_POST_TEXT = 3_000;
const MAX_POST_TEXT = 6_000;

type Row = LoadedClaim["evidence"][number] | LoadedClaim["counterEvidence"][number];

const origin = (row: Row): AttachedEvidence => ({
  id: row.id,
  type: row.type as EvidenceType,
  sourceId: row.sourceId,
  sourceGroupId: row.source?.groupId ?? null,
  submittedById: row.submittedById,
});

/** One side's sources as counted: every piece attached, and the independent clusters among the ones that count. */
function countSide(rows: readonly Row[]): Breakdown["sources"]["supporting"] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const clusters = clusterByIndependence(rows.filter((row) => row.type !== "OPINION").map(origin)).map((cluster) => {
    const first = byId.get(cluster.items[0].id)!;
    const evidenceIds = cluster.items.map((item) => item.id);
    if (cluster.key.startsWith("group:") && first.source?.group) {
      const names = [...new Set(cluster.items.map((item) => byId.get(item.id)!.source?.name).filter(Boolean))].join(", ");
      const why = first.source.group.kind === "OWNER" ? "one owner" : "one original report";
      return { kind: "group" as const, label: `${first.source.group.name} (${why}${names ? `: ${names}` : ""})`, evidenceIds };
    }
    if (cluster.key.startsWith("source:") && first.source) return { kind: "source" as const, label: first.source.name, evidenceIds };
    return { kind: "unsourced" as const, label: "No named source (attached by one person)", evidenceIds };
  });
  return { total: rows.length, independent: clusters.length, clusters };
}

const MEDIA_WORDS: Record<string, string> = { IMAGE: "A photo", VIDEO: "A video", DOCUMENT: "A document" };

/** Everything the model will be shown about this claim. */
export async function gatherMaterial(claim: LoadedClaim, readPage: PageReader): Promise<Material> {
  const rows: { row: Row; side: MaterialItem["side"]; says: string | null }[] = [
    ...claim.evidence.map((row) => ({ row, side: "supporting" as const, says: row.note })),
    ...claim.counterEvidence.map((row) => ({ row, side: "countering" as const, says: row.explanation })),
  ];
  const mediaIds = rows.map(({ row }) => row.mediaId).filter((id): id is string => Boolean(id));
  const postIds = rows.map(({ row }) => row.linkedPostId).filter((id): id is string => Boolean(id));
  const [media, posts] = await Promise.all([
    mediaIds.length ? db.mediaAsset.findMany({ where: { id: { in: mediaIds } }, select: { id: true, kind: true, altText: true, capturedAt: true } }) : [],
    postIds.length
      ? db.post.findMany({ where: { id: { in: postIds } }, select: { id: true, headline: true, body: true, removedAt: true, createdAt: true, anonymous: true, author: { select: { username: true } } } })
      : [],
  ]);
  const mediaById = new Map(media.map((item) => [item.id, item]));
  const postById = new Map(posts.map((item) => [item.id, item]));

  // Pages are read for the first few links only; the rest are named but marked as not read.
  let pagesLeft = MAX_PAGES_READ;
  const counters = { supporting: 0, countering: 0 };
  const items = await Promise.all(
    rows.map(async ({ row, side, says }): Promise<MaterialItem> => {
      counters[side] += 1;
      const base = {
        ref: `${side === "supporting" ? "E" : "C"}${counters[side]}`,
        id: row.id,
        side,
        type: row.type as EvidenceType,
        url: row.url,
        sourceName: row.source?.name ?? null,
        submitterSays: says?.trim() || null,
        attachedAt: row.createdAt.toISOString().slice(0, 10),
      };
      if (row.url) {
        const named = row.title?.trim() || hostOf(row.url) || "A link";
        if (pagesLeft <= 0) return { ...base, label: named, read: "not-read", content: null, contentNote: "too many links are attached for all of them to be read" };
        pagesLeft -= 1;
        try {
          const page = await readPage(row.url);
          if (!page.text.trim()) return { ...base, label: named, read: "not-read", content: null, contentNote: "the page had no readable text" };
          return { ...base, label: row.title?.trim() || page.title || named, read: "read", content: page.text, contentNote: null };
        } catch (error) {
          const why = error instanceof NotFetchable ? error.message : "could not be reached";
          return { ...base, label: named, read: "not-read", content: null, contentNote: `the linked page could not be read (${why})` };
        }
      }
      if (row.linkedPostId) {
        const cited = postById.get(row.linkedPostId);
        if (!cited || cited.removedAt) return { ...base, label: row.title?.trim() || "A post on Prosophic", read: "not-read", content: null, contentNote: "the post cited is no longer available" };
        // (an anonymous post's author is never named, to the AI either: lib/posts/anonymous.ts)
        const by = cited.author.username && !cited.anonymous ? ` by @${cited.author.username}` : "";
        return {
          ...base,
          label: row.title?.trim() || `A post on Prosophic${by}${cited.headline ? `: ${cited.headline}` : ""}`,
          read: "read",
          content: [cited.headline, cited.body].filter(Boolean).join("\n\n").slice(0, MAX_CITED_POST_TEXT),
          contentNote: null,
        };
      }
      const file = row.mediaId ? mediaById.get(row.mediaId) : null;
      const what = file ? `${MEDIA_WORDS[file.kind] ?? "A file"} uploaded to Prosophic` : "An uploaded file";
      const described = file?.altText ? `${what}, described by its uploader as: ${file.altText}` : what;
      return {
        ...base,
        label: row.title?.trim() || described,
        read: "no-link",
        content: null,
        contentNote: `${described}${file?.capturedAt ? `; its uploader says it was taken ${file.capturedAt.toISOString().slice(0, 10)}` : ""}. This analysis cannot view uploaded files`,
      };
    }),
  );

  return {
    claim: claim.text,
    post: {
      kind: claim.post.type.toLowerCase().replace(/_/g, " "),
      headline: claim.post.headline,
      body: claim.post.body.slice(0, MAX_POST_TEXT),
      postedAt: claim.post.createdAt.toISOString().slice(0, 10),
      eventAt: claim.post.eventAt ? claim.post.eventAt.toISOString().slice(0, 10) : null,
    },
    items,
    sources: { supporting: countSide(claim.evidence), countering: countSide(claim.counterEvidence) },
  };
}

/** The model's reply as a checked answer, or what is wrong with it. */
export function parseAnswer(raw: string): { ok: true; answer: ModelAnswer } | { ok: false; problem: string } {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return { ok: false, problem: "it was not a JSON object." };
  let data: unknown;
  try {
    data = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return { ok: false, problem: "it was not valid JSON." };
  }
  const parsed = modelAnswer.safeParse(data);
  if (parsed.success) return { ok: true, answer: parsed.data };
  const issues = parsed.error.issues.slice(0, 6).map((issue) => `"${issue.path.join(".")}": ${issue.message}`);
  return { ok: false, problem: `it did not have the required shape (${issues.join("; ")}).` };
}

const squash = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** Takes out any web address the analysis mentions that is not one of the attached links' sites. */
export function removeUnattachedLinks(text: string, attachedHosts: ReadonlySet<string>): string {
  return text.replace(/\bhttps?:\/\/[^\s<>"')\]]+/gi, (link) => {
    const host = hostOf(link);
    return host && attachedHosts.has(host) ? link : "[a link that is not among the attached evidence was removed]";
  });
}

/**
 * The stored Breakdown: the model's answer, held to the material. What it names that it was not given is dropped, the
 * counts are the code's own, and the rating is the one the attached evidence can bear.
 */
export function assembleBreakdown(material: Material, answer: ModelAnswer, claim: LoadedClaim, model: { provider: string; name: string }, now: Date): Breakdown {
  const byRef = new Map(material.items.map((item) => [item.ref.toUpperCase(), item]));
  const lookUp = (ref: string | null) => (ref ? byRef.get(ref.replace(/[^A-Za-z0-9]/g, "").toUpperCase()) ?? null : null);
  const hosts = new Set(material.items.map((item) => (item.url ? hostOf(item.url) : null)).filter((host): host is string => Boolean(host)));
  const clean = (text: string) => removeUnattachedLinks(text, hosts);

  const said = new Map<string, { proves: string; doesNotProve: string }>();
  for (const entry of answer.evidence) {
    const item = lookUp(entry.id);
    if (item && !said.has(item.id)) said.set(item.id, { proves: clean(entry.proves), doesNotProve: clean(entry.doesNotProve) });
  }

  const written = squash([material.claim, material.post.headline ?? "", material.post.body].join(" "));
  const phrases = answer.framing.phrases.filter((phrase) => written.includes(squash(phrase.text))).map((phrase) => ({ text: phrase.text, why: clean(phrase.why) }));

  const derived = deriveStatus({ evidence: claim.evidence.map(origin), counterEvidence: claim.counterEvidence.map(origin), factCheckRating: answer.rating });
  const rating: FactCheckRating = answer.rating === "INSUFFICIENT_EVIDENCE" && derived.status === "UNSUPPORTED" ? "INSUFFICIENT_EVIDENCE" : derived.status;

  return breakdownSchema.parse({
    version: 1,
    rating,
    ratingNotApplied: rating === answer.rating ? null : answer.rating,
    confidence: answer.confidence,
    reasoning: clean(answer.reasoning),
    sources: material.sources,
    evidenceChain: material.items.map((item) => ({
      id: item.id,
      ref: item.ref,
      side: item.side,
      type: item.type,
      label: item.label,
      sourceName: item.sourceName,
      proves: said.get(item.id)?.proves ?? null,
      doesNotProve: said.get(item.id)?.doesNotProve ?? null,
      read: item.read,
    })),
    origin: { earliestEvidenceId: lookUp(answer.origin.earliestEvidenceId)?.id ?? null, account: clean(answer.origin.account) },
    framing: {
      loadedness: answer.framing.loadedness,
      label: LOADEDNESS_LABEL[answer.framing.loadedness],
      leansToward: answer.framing.leansToward,
      reasoning: clean(answer.framing.reasoning),
      phrases,
      oneSidedSourcing: answer.framing.oneSidedSourcing,
    },
    whatWouldChange: answer.whatWouldChange.map(clean),
    model: { provider: model.provider, name: model.name, generatedAt: now.toISOString() },
  } satisfies Breakdown);
}

/** Asks the model, once more if its first answer was unusable. Throws if the second is too (the queue tries later). */
async function ask(provider: Provider, material: Material): Promise<ModelAnswer> {
  const first = parseAnswer(await provider.complete({ system: SYSTEM_PROMPT, user: userPrompt(material) }));
  if (first.ok) return first.answer;
  const second = parseAnswer(await provider.complete({ system: SYSTEM_PROMPT, user: retryPrompt(material, first.problem) }));
  if (second.ok) return second.answer;
  throw new Error(`the model's answer could not be used: ${second.problem}`);
}

export async function factCheckClaim(claimId: string, options: FactCheckOptions = {}): Promise<FactCheckOutcome> {
  const claim = await loadClaim(claimId);
  if (!claim) return { outcome: "gone" };
  const hash = inputHash(claim);
  const current = claim.factChecks[0];
  if (current && current.inputHash === hash) return { outcome: "current", factCheckId: current.id };

  const provider = options.provider === undefined ? providerFromEnvironment() : options.provider;
  if (!provider) return { outcome: "no-provider" };

  const material = await gatherMaterial(claim, options.readPage ?? ((url) => fetchPageText(url)));
  const answer = await ask(provider, material);
  const result = assembleBreakdown(material, answer, claim, { provider: provider.name, name: provider.model }, (options.now ?? (() => new Date()))());

  const stored = await db.$transaction(async (tx) => {
    // (only if the claim is as it was when the analysis began)
    const latest = await tx.claim.findUnique({
      where: { id: claimId },
      select: { _count: { select: { evidence: true, counterEvidence: true } }, factChecks: { orderBy: { version: "desc" }, take: 1, select: { version: true } } },
    });
    if (!latest || latest._count.evidence !== claim.evidence.length || latest._count.counterEvidence !== claim.counterEvidence.length) return null;
    await tx.factCheck.updateMany({ where: { claimId, supersededAt: null }, data: { supersededAt: new Date() } });
    return tx.factCheck.create({
      data: {
        claimId,
        version: (latest.factChecks[0]?.version ?? 0) + 1,
        rating: result.rating,
        confidence: result.confidence,
        breakdown: result as unknown as Prisma.InputJsonValue,
        provider: provider.name,
        model: provider.model,
        inputHash: hash,
      },
      select: { id: true, version: true },
    });
  });
  if (!stored) return { outcome: "changed" };
  await refreshClaimAndPost(claimId);
  if (!current || current.rating !== result.rating) {
    await notify({ userId: claim.post.authorId, kind: "ANALYSIS", postId: claim.post.id, claimId, detail: claim.text });
  }
  return { outcome: "stored", factCheckId: stored.id, version: stored.version, rating: result.rating };
}
