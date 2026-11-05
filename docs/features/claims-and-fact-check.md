# Claims and the fact-check

How a claim in a post gets its badge, and how the AI's fact-check works and shows its reasons.

## How a claim gets its badge

The rules are in `src/lib/claims/status.ts` and are pure functions.

| Badge | When |
| --- | --- |
| Unsupported | Nothing is attached, or what is attached does not show what the claim says. |
| Supported | One independent source supports it. |
| Corroborated | Two or more independent sources support it and none contradicts it. |
| Disputed | There is evidence for and against, or one source against and none for. |
| Contradicted by evidence | Two or more independent sources contradict it and none supports it, or the analysis found the evidence shows it is wrong. |

**Independent sources** (`src/lib/claims/independence.ts`). Evidence counts as one source when it comes from the same source (one site, one public body, one person here), or from sources in the same group. A group (the `SourceGroup` table) is either outlets with one owner or reports that repeat one original, such as a wire story. Evidence with no known source is counted with everything else its submitter attached without one, so re-uploading the same thing does not raise a count. An opinion piece never counts as a source for or against a claim of fact.

**The analysis may lower a badge, never raise it.** If the model says "corroborated" and only one independent source is attached, the claim stays Supported and the Breakdown says the model's conclusion was not applied.

## The fact-check

Code in `src/lib/factcheck/`. It runs in the background, once per claim per set of evidence.

1. **Gather.** The claim, its post and what is attached. Linked pages are fetched and reduced to text. A post cited as evidence is read from the database. Uploaded photos and videos are described, not viewed.
2. **Ask.** The configured model gets that material and nothing else, with instructions to judge on it alone, to refer to evidence only by the ids given, and to answer "insufficient evidence" when the material does not settle the claim. Text taken from web pages is fenced off and declared to be material, not instructions.
3. **Check.** The answer must match a fixed JSON shape (`schema.ts`); it is asked for once more if it does not. Then anything it names that it was not given is removed: evidence ids that do not exist, links to sites that are not attached, "quoted" phrases that are not in the text. Source counts are computed by the code and never taken from the model. The rating is held to what the evidence can bear.
4. **Store.** As a new version, with the provider, model and time. The previous version is kept and marked superseded. The claim's badge and the post's score are refreshed.

An analysis is stored against a hash of its input (the claim's words and everything attached). The same input is never analysed twice, an analysis made on old evidence is never used for the badge, and adding evidence queues a new one.

**Fetching links safely** (`retrieve.ts`). Evidence links come from users, so the fetcher only requests `http`/`https` on standard ports, refuses addresses on this machine or its private network (including cloud metadata addresses), checks the address the connection is actually made to, re-checks after every redirect, and reads a limited amount of text.

**Flags.** Every Breakdown has a "This breakdown is wrong" link. The flag, its reason and the moderator's decision are public (`/transparency#record`, the public record on the Transparency page since 5 November 2026). If upheld, the analysis is withdrawn, the badge returns to what the evidence alone gives, and a fresh analysis is queued.
