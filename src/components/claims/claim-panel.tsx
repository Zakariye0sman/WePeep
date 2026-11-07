// One claim, with everything behind it: its badge and why, the evidence for and against, and the Breakdown -- the
// analysis in full, with what it was given, what it concluded, who made it, and how to say it is wrong.
import { serverT } from "@/lib/site/i18n-server";
import Link from "next/link";

import { attachEvidenceAction, flagAction, helpfulAction } from "@/app/actions";
import { SignInOrGetApp } from "@/components/shell/app-only";
import { ActionForm } from "@/components/shell/action-form";
import { RATING_LABEL, StatusBadge } from "@/components/claims/badge";
import { EVIDENCE_TYPES, type ClaimStatus, type FactCheckRating } from "@/lib/claims/status";
import type { Breakdown } from "@/lib/factcheck/schema";
import { dayOnly, EVIDENCE_TYPE_LABEL, excerpt, fullDate } from "@/lib/site/format";
import { readBreakdown, type AttachedRow, type FullClaim } from "@/lib/posts/queries";
import { hostOf } from "@/lib/site/text";

type Viewer = { id: string } | null;

const CONFIDENCE_LABEL: Record<string, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High" };
const READ_LABEL: Record<string, string> = { read: "Read by the analysis", "not-read": "Could not be read: known by its description only", "no-link": "An uploaded file: described, not viewed, by the analysis" };
const FLAG_STATUS: Record<string, string> = { OPEN: "Waiting to be looked at", UPHELD: "Upheld", REJECTED: "Not upheld" };

async function EvidenceItem({ item, side, says, viewer, helped, returnTo }: { item: AttachedRow; side: "supporting" | "countering"; says: string | null; viewer: Viewer; helped: boolean; returnTo: string }) {
  const t = await serverT();
  const label = item.title || (item.url ? hostOf(item.url) : null) || (item.media ? t({ IMAGE: "Photo", VIDEO: "Video", DOCUMENT: "Document", AUDIO: "Recording" }[item.media.kind]) : null) || (item.linkedPost ? item.linkedPost.headline || excerpt(item.linkedPost.body, 80) : t("Evidence"));
  const href = item.url ?? (item.media ? `/media/${item.media.id}` : item.linkedPost && !item.linkedPost.removedAt ? `/post/${item.linkedPost.id}` : null);
  const own = viewer?.id === item.submittedBy.id;
  return (
    <li className="rounded-2xl bg-surface p-3">
      <p className="kicker">{t(EVIDENCE_TYPE_LABEL[item.type])}</p>
      <p className="mt-1 font-semibold">
        {href ? (
          <a href={href} className="link" {...(item.url ? { target: "_blank", rel: "noopener noreferrer nofollow ugc" } : {})}>
            {label}
          </a>
        ) : (
          label
        )}
      </p>
      {item.media?.kind === "IMAGE" ? (
        // eslint-disable-next-line @next/next/no-img-element -- an uploaded file served by this site
        <img src={`/media/${item.media.id}`} alt={item.media.altText ?? ""} loading="lazy" className="mt-2 max-h-48 rounded border border-rule" />
      ) : null}
      {says ? <p className="mt-1 text-sm">{says}</p> : null}
      <p className="mt-1 text-xs text-ink-soft">
        {item.source ? (
          <>
            {t("Source: {name}", { name: item.source.name })}
            {item.source.group ? ` (${item.source.group.kind === "OWNER" ? t("same owner as others in {group}", { group: item.source.group.name }) : t("repeats the original in {group}", { group: item.source.group.name })})` : ""}
            {" · "}
          </>
        ) : (
          t("No named source · ")
        )}
        {t("Attached {day}", { day: dayOnly(item.createdAt) })}
        {item.submittedBy.username ? (
          <>
            {t(" by ")}
            <Link href={`/u/${item.submittedBy.username}`} className="hover:underline">@{item.submittedBy.username}</Link>
          </>
        ) : null}
      </p>
      {item._count.votes ? <p className="mt-2 text-sm text-ink-soft app:hidden">{item._count.votes === 1 ? t("Helped 1 person.") : t("Helped {count} people.", { count: item._count.votes })}</p> : null}
      <form action={helpfulAction} className="mt-2" data-acts>
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="side" value={side} />
        <input type="hidden" name="returnTo" value={returnTo} />
        <button type="submit" className="button button-small" aria-pressed={helped} disabled={own} title={own ? t("You attached this") : undefined}>
          {t("This evidence helped")} · {item._count.votes}
        </button>
      </form>
    </li>
  );
}

async function Sources({ name, side }: { name: string; side: Breakdown["sources"]["supporting"] }) {
  const t = await serverT();
  return (
    <div>
      <p className="font-semibold">
        {name}: {side.total === 0 ? t("nothing attached") : t("{pieces} attached, counting as {sources}", { pieces: side.total === 1 ? t("1 piece") : t("{count} pieces", { count: side.total }), sources: side.independent === 1 ? t("1 independent source") : t("{count} independent sources", { count: side.independent }) })}
      </p>
      {side.clusters.length ? (
        <ul className="mt-1 list-disc pl-5 text-sm">
          {side.clusters.map((cluster, index) => (
            <li key={index}>
              {cluster.label}
              {cluster.evidenceIds.length > 1 ? t(" — {count} pieces, counted once", { count: cluster.evidenceIds.length }) : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

async function Analysis({ check, breakdown, stale, viewer, returnTo }: { check: FullClaim["factChecks"][number]; breakdown: Breakdown; stale: boolean; viewer: Viewer; returnTo: string }) {
  const t = await serverT();
  const refOf = new Map(breakdown.evidenceChain.map((item) => [item.id, item.ref]));
  return (
    <div className="mt-3 space-y-5">
      {stale ? (
        <p className="rounded-2xl bg-surface p-3 text-sm">
          {t("Evidence has been added since this analysis was written. The badge above already reflects the new evidence; a new analysis is on its way.")}
        </p>
      ) : null}

      <section aria-label={t("Rating")}>
        <p className="flex flex-wrap items-center gap-2">
          <StatusBadge status={breakdown.rating} />
          <span className="text-sm text-ink-soft">{t("Confidence: {level}", { level: t(CONFIDENCE_LABEL[breakdown.confidence]) })}</span>
        </p>
        <p className="mt-2">{breakdown.reasoning}</p>
        {breakdown.ratingNotApplied ? (
          <p className="mt-2 text-sm text-ink-soft">
            {t("The analysis concluded “{rating}”. That is more than the attached evidence can bear by the fixed rules, so it was not applied.", { rating: t(RATING_LABEL[breakdown.ratingNotApplied]) })}
          </p>
        ) : null}
      </section>

      <section aria-label={t("Sources")}>
        <h4 className="kicker">{t("Sources, and how many are independent")}</h4>
        <div className="mt-2 space-y-2">
          <Sources name={t("For the claim")} side={breakdown.sources.supporting} />
          <Sources name={t("Against the claim")} side={breakdown.sources.countering} />
        </div>
        <p className="hint mt-2">{t("Outlets with one owner, and reports that repeat one original, count as one source. Opinion pieces are not counted.")}</p>
      </section>

      {breakdown.evidenceChain.length ? (
        <section aria-label={t("Evidence chain")}>
          <h4 className="kicker">{t("What each piece of evidence shows")}</h4>
          <ol className="mt-2 space-y-3">
            {breakdown.evidenceChain.map((item) => (
              <li key={item.id} className="rounded-2xl bg-surface p-3">
                <p className="font-semibold">
                  <span className="font-mono text-sm text-ink-soft">{item.ref}</span> {item.label}
                </p>
                <p className="text-xs text-ink-soft">
                  {item.side === "supporting" ? t("Attached for the claim") : t("Attached against the claim")} · {t(EVIDENCE_TYPE_LABEL[item.type])}
                  {item.sourceName ? ` · ${item.sourceName}` : ""} · {t(READ_LABEL[item.read])}
                </p>
                {item.proves ? (
                  <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="font-semibold">{t("What it shows")}</dt>
                      <dd>{item.proves}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">{t("What it does not show")}</dt>
                      <dd>{item.doesNotProve}</dd>
                    </div>
                  </dl>
                ) : (
                  <p className="mt-2 text-sm text-ink-soft">{t("The analysis did not comment on this piece.")}</p>
                )}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section aria-label={t("Origin")}>
        <h4 className="kicker">{t("Where the claim came from")}</h4>
        <p className="mt-2">{breakdown.origin.account}</p>
        {breakdown.origin.earliestEvidenceId && refOf.has(breakdown.origin.earliestEvidenceId) ? (
          <p className="mt-1 text-sm text-ink-soft">{t("Earliest appearance among the attached evidence: {ref}.", { ref: refOf.get(breakdown.origin.earliestEvidenceId) ?? "" })}</p>
        ) : null}
      </section>

      <section aria-label={t("Framing")}>
        <h4 className="kicker">{t("Wording and framing")}</h4>
        <div className="mt-2 flex items-center gap-3">
          <div className="meter w-32" role="img" aria-label={t("{label}: {level} out of 4", { label: breakdown.framing.label, level: breakdown.framing.loadedness })}>
            {[1, 2, 3, 4].map((step) => (
              <span key={step} data-on={step <= breakdown.framing.loadedness} />
            ))}
          </div>
          <span className="font-semibold">{breakdown.framing.label}</span>
        </div>
        {breakdown.framing.leansToward ? <p className="mt-2 text-sm">{t("Leans: {side}", { side: breakdown.framing.leansToward })}</p> : null}
        <p className="mt-2">{breakdown.framing.reasoning}</p>
        {breakdown.framing.phrases.length ? (
          <ul className="mt-2 space-y-1 text-sm">
            {breakdown.framing.phrases.map((phrase, index) => (
              <li key={index}>
                <q className="font-semibold">{phrase.text}</q> — {phrase.why}
              </li>
            ))}
          </ul>
        ) : null}
        {breakdown.framing.oneSidedSourcing ? <p className="mt-2 text-sm">{t("The sourcing is one-sided: the evidence attached comes from one side of the question.")}</p> : null}
        <p className="hint mt-2">{t("This describes the wording. It is not part of the rating, and no claim is rated lower for the view it takes.")}</p>
      </section>

      <section aria-label={t("What would change this rating")}>
        <h4 className="kicker">{t("What would change this rating")}</h4>
        <ul className="mt-2 list-disc pl-5">
          {breakdown.whatWouldChange.map((change, index) => (
            <li key={index}>{change}</li>
          ))}
        </ul>
      </section>

      <section aria-label={t("About this analysis")} className="rounded-2xl bg-surface p-3 text-sm">
        {check.provider === "seed" ? (
          <p>
            <strong>{t("This is demo data.")}</strong> {t("This analysis is an example written by hand to show what a Breakdown looks like; the post, the people and the sources in it are invented. On real posts the Breakdown is written by an AI model, and this box names the model and the date. Version {version}.", { version: check.version })}
          </p>
        ) : (
          <p>
            <strong>{t("Written by an AI model")}</strong>{t(", not a person: {model} (via {provider}), on", { model: check.model ?? "", provider: check.provider ?? "" })}{" "}
            <time dateTime={check.createdAt.toISOString()}>{fullDate(check.createdAt)}</time>{t(". Version {version}. It was given only the claim, its post and the evidence listed here. It can be wrong.", { version: check.version })}
          </p>
        )}
        <p className="mt-1">
          {t("The badge follows fixed rules on the attached evidence; this analysis can lower it but never raise it.")} <Link href="/help#fact-check" className="link">{t("How the fact-check works")}</Link>
        </p>
      </section>

      <section aria-label={t("Flags on this analysis")}>
        <h4 className="kicker">{t("Flags on this analysis (public)")}</h4>
        {check.flags.length ? (
          <ul className="mt-2 space-y-2 text-sm">
            {check.flags.map((flag) => (
              <li key={flag.id} className="rounded-2xl bg-surface p-3">
                <p>
                  <strong>{t(FLAG_STATUS[flag.status])}</strong> · {t("flagged {day}", { day: dayOnly(flag.createdAt) })}
                  {flag.raisedBy.username ? t(" by @{name}", { name: flag.raisedBy.username }) : ""}
                </p>
                <p className="mt-1">“{flag.reason}”</p>
                {flag.resolution ? <p className="mt-1 text-ink-soft">{t("Moderator: {words}", { words: flag.resolution })}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">{t("None.")}</p>
        )}
        <details className="mt-2" data-acts>
          <summary className="link cursor-pointer text-sm">{t("This breakdown is wrong")}</summary>
          {viewer ? (
            <ActionForm action={flagAction} submitLabel={t("Flag this analysis")} className="mt-2" submitClassName="button button-small">
              <input type="hidden" name="kind" value="BREAKDOWN_WRONG" />
              <input type="hidden" name="factCheckId" value={check.id} />
              <input type="hidden" name="returnTo" value={returnTo} />
              <label htmlFor={`flag-${check.id}`} className="label">{t("What is wrong with it?")}</label>
              <textarea id={`flag-${check.id}`} name="reason" required minLength={10} maxLength={1000} rows={3} className="field" />
              <p className="hint mt-1">{t("Your flag, your reason and the moderator's decision are public.")}</p>
            </ActionForm>
          ) : (
            <p className="mt-2 text-sm">
              <SignInOrGetApp returnTo={returnTo} /> {t("to flag it.")}
            </p>
          )}
        </details>
      </section>
    </div>
  );
}

async function AttachForm({ claimId, side, returnTo }: { claimId: string; side: "supporting" | "countering"; returnTo: string }) {
  const t = await serverT();
  const id = `${side}-${claimId}`;
  return (
    <ActionForm action={attachEvidenceAction} submitLabel={side === "supporting" ? t("Attach evidence") : t("Attach counter-evidence")} className="mt-2 space-y-3" submitClassName="button button-small button-primary">
      <input type="hidden" name="claimId" value={claimId} />
      <input type="hidden" name="side" value={side} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <div>
        <label htmlFor={`url-${id}`} className="label">{t("Link")}</label>
        <input id={`url-${id}`} name="url" type="url" required maxLength={2000} placeholder="https://" className="field" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`type-${id}`} className="label">{t("What kind of evidence is it?")}</label>
          <select id={`type-${id}`} name="type" className="field" defaultValue="NEWS_ARTICLE">
            {EVIDENCE_TYPES.map((type) => (
              <option key={type} value={type}>{t(EVIDENCE_TYPE_LABEL[type])}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`title-${id}`} className="label">{t("Title (optional)")}</label>
          <input id={`title-${id}`} name="title" maxLength={200} className="field" />
        </div>
      </div>
      <div>
        <label htmlFor={`note-${id}`} className="label">{side === "supporting" ? t("What does it show? (optional)") : t("What does it show, and why does that contradict the claim?")}</label>
        <textarea id={`note-${id}`} name="note" rows={2} maxLength={1000} required={side === "countering"} className="field" />
      </div>
    </ActionForm>
  );
}

export async function ClaimPanel({ claim, number, postId, viewer, helped, returnTo }: { claim: FullClaim; number: number; postId: string; viewer: Viewer; helped: ReadonlySet<string>; returnTo: string }) {
  const t = await serverT();
  const status = claim.status as ClaimStatus;
  const current = claim.factChecks.find((check) => !check.supersededAt) ?? null;
  const breakdown = current ? readBreakdown(current.breakdown) : null;
  const earlier = claim.factChecks.filter((check) => check.supersededAt);
  const newestEvidence = Math.max(0, ...claim.evidence.map((item) => item.createdAt.getTime()), ...claim.counterEvidence.map((item) => item.createdAt.getTime()));
  const stale = Boolean(current && newestEvidence > current.createdAt.getTime());

  return (
    <section id={`claim-${claim.id}`} aria-label={t("Claim {number}", { number })} className="card scroll-mt-20 p-4">
      <p className="kicker">{t("Claim {number}", { number })}</p>
      <blockquote className="mt-1 border-l-4 border-rule-strong pl-3 font-display text-lg">{claim.text}</blockquote>
      <p className="mt-3 flex flex-wrap items-center gap-2">
        <StatusBadge status={status} />
        <span className="text-sm">{claim.statusReason}</span>
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="font-semibold">{t("Evidence for")}{claim.evidence.length ? ` (${claim.evidence.length})` : ""}</h3>
          {claim.evidence.length ? (
            <ul className="mt-2 space-y-2">
              {claim.evidence.map((item) => (
                <EvidenceItem key={item.id} item={item} side="supporting" says={item.note} viewer={viewer} helped={helped.has(item.id)} returnTo={returnTo} />
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-soft">{t("Nothing attached.")}</p>
          )}
        </div>
        <div>
          <h3 className="font-semibold">{t("Evidence against")}{claim.counterEvidence.length ? ` (${claim.counterEvidence.length})` : ""}</h3>
          {claim.counterEvidence.length ? (
            <ul className="mt-2 space-y-2">
              {claim.counterEvidence.map((item) => (
                <EvidenceItem key={item.id} item={item} side="countering" says={item.explanation} viewer={viewer} helped={helped.has(item.id)} returnTo={returnTo} />
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-soft">{t("Nothing attached.")}</p>
          )}
        </div>
      </div>

      <details data-breakdown className="mt-4 rounded-2xl bg-surface p-3">
        <summary className="cursor-pointer font-semibold">{t("Breakdown: why it is rated this way")}</summary>
        {current && breakdown ? (
          <Analysis check={current} breakdown={breakdown} stale={stale} viewer={viewer} returnTo={returnTo} />
        ) : (
          <div className="mt-3 space-y-2 text-sm">
            <p>
              {current
                ? t("An analysis exists but was written in an older format and cannot be shown. A new one will replace it.")
                : t("No analysis has been written for this claim yet. If one is on its way it will appear here; nothing needs to be done.")}
            </p>
            <p>
              {t("The badge above does not wait for it: it comes from the evidence attached, by fixed rules.")} <Link href="/help#badges" className="link">{t("How badges are decided")}</Link>
            </p>
          </div>
        )}
        {earlier.length ? (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold">{t("Earlier analyses ({count})", { count: earlier.length })}</summary>
            <ul className="mt-2 space-y-1 text-sm text-ink-soft">
              {earlier.map((check) => (
                <li key={check.id}>
                  {t("Version {version}, {date}: {rating} ({model}). Replaced {day}", { version: check.version, date: fullDate(check.createdAt), rating: t(RATING_LABEL[check.rating as FactCheckRating]), model: check.model ?? "", day: check.supersededAt ? dayOnly(check.supersededAt) : "" })}
                  {check.flags.some((flag) => flag.status === "UPHELD") ? t(" after a flag was upheld") : t(" when the evidence changed")}.
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </details>

      {/* (challenging a claim and attaching evidence are in the app; on the website the claim and its evidence are read) */}
      <div className="mt-3 flex flex-wrap gap-2" data-acts>
        <Link href={`/new?replyTo=${postId}&challenge=${claim.id}`} className="button button-small">{t("Challenge this claim")}</Link>
      </div>
      {viewer ? (
        <div className="mt-2 grid gap-2 md:grid-cols-2" data-acts>
          <details>
            <summary className="link cursor-pointer text-sm">{t("Add evidence for this claim")}</summary>
            <AttachForm claimId={claim.id} side="supporting" returnTo={returnTo} />
          </details>
          <details>
            <summary className="link cursor-pointer text-sm">{t("Add evidence against it")}</summary>
            <AttachForm claimId={claim.id} side="countering" returnTo={returnTo} />
          </details>
        </div>
      ) : null}
    </section>
  );
}
