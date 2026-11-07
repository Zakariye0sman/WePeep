// The portal's pages: what each shows, and the forms on it. (Its data: data.ts. Its frame and its safety: html.ts.)
import { FEEDBACK_KIND_LABEL, type FeedbackKind } from "@/lib/site/feedback";
import { REMOVAL_LABEL, REMOVAL_REASONS, type RemovalReason } from "@/lib/moderation/removal-reasons";
import { KIND_WORDS, OUTCOME_WORDS, SOURCE_WORDS, type RequestKind, type RequestSource, type requestCounts } from "@/lib/site/authority-requests";

import type * as data from "./data";
import { badge, excerpt, form, Html, html, tabs, type Tone, who } from "./html";
import type { FeedbackRows } from "./server";

export type Body = { title: string; at: string; body: Html };
type Rows<T extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<T>>;

const KIND_LABEL: Record<string, string> = { REPORT: "Report", FOOTAGE: "Footage", LOCAL_ISSUE: "Local issue", DEBATE: "Discussion" };
const FLAG_LABEL = (kind: string) => (kind === "BREAKDOWN_WRONG" ? "Fact-check is wrong" : kind === "MISLEADING" ? "False or misleading" : REMOVAL_LABEL[kind as RemovalReason] ?? kind);
const FLAG_STATUS: Record<string, [string, Tone]> = { OPEN: ["Open", "warn"], UPHELD: ["Upheld", "bad"], REJECTED: ["Not upheld", "plain"] };
const CLAIM_TONE: Record<string, Tone> = { SUPPORTED: "good", CORROBORATED: "good", DISPUTED: "warn", CONTRADICTED: "bad", UNSUPPORTED: "plain" };
const ROLE_LABEL: Record<string, string> = { USER: "Member", MODERATOR: "Moderator", ADMIN: "Administrator" };
const lower = (text: string) => text.charAt(0) + text.slice(1).toLowerCase().replace(/_/g, " ");

const flagStatus = (status: string) => badge(...(FLAG_STATUS[status] ?? [status, "plain" as Tone]));
const nothing = (what = "Nothing here.") => html`<p class="muted">${what}</p>`;

/** What a post is: its kind, a clip, or a reply. */
function postKind(row: { type: string; clip: boolean; parentId: string | null }): string {
  if (row.parentId) return "Reply";
  return row.clip ? "Clip" : KIND_LABEL[row.type] ?? lower(row.type);
}

/** Whether a post is up, taken down by a moderator (and why), or deleted by its author. */
function postState(row: { removedAt: Date | null; removalReason: string | null }): Html {
  if (!row.removedAt) return badge("Up", "good");
  if (row.removalReason) return badge(`Taken down: ${REMOVAL_LABEL[row.removalReason as RemovalReason] ?? row.removalReason}`, "bad");
  return badge("Deleted by its author", "plain");
}

function postTable(rows: Rows<typeof data.posts>, showAuthor = true): Html {
  if (rows.length === 0) return nothing();
  return html`<table>
<thead><tr><th>Posted</th>${showAuthor ? html`<th>By</th>` : ""}<th>What</th><th>Post</th><th>State</th></tr></thead>
<tbody>${rows.map(
    (row) => html`<tr>
<td class="small">${row.createdAt}</td>
${showAuthor ? html`<td>${who(row.author)}</td>` : ""}
<td>${postKind(row)}</td>
<td><a href="/posts/${row.id}">${excerpt(row.headline || row.body, 90) || "(no words)"}</a>${row._count.flags > 0 ? html` ${badge(`${row._count.flags} open ${row._count.flags === 1 ? "flag" : "flags"}`, "warn")}` : ""}</td>
<td>${postState(row)}</td>
</tr>`,
  )}</tbody>
</table>`;
}

function mediaOf(items: { id: string; kind: string }[]): Html {
  if (items.length === 0) return html``;
  return html`<div class="media">${items.map((item) =>
    item.kind === "IMAGE"
      ? html`<a href="/media/${item.id}"><img src="/media/${item.id}" alt="A picture in the post"></a>`
      : item.kind === "VIDEO"
        ? html`<video src="/media/${item.id}" controls preload="metadata"></video>`
        : item.kind === "AUDIO"
          ? html`<audio src="/media/${item.id}" controls preload="metadata"></audio>`
          : html`<a href="/media/${item.id}">Open the document</a>`,
  )}</div>`;
}

/** An address someone gave, as a link only if it is an ordinary web address. */
const outLink = (url: string, label: string) => (/^https?:\/\//i.test(url) ? html`<a href="${url}" rel="noreferrer noopener">${label}</a>` : html`${label}`);

const megabytes = (bytes: number | null) => (bytes === null ? "unknown size" : `${(bytes / 1_048_576).toFixed(1)} MB`);

// ---------------------------------------------------------------- Overview

export function overviewPage(seen: Rows<typeof data.overview>, sys: Rows<typeof data.system>): Body {
  const { counts, jobs } = seen;
  const stat = (number: number, label: string, href?: string) =>
    html`<div class="stat"><b>${href ? html`<a href="${href}">${number}</a>` : number}</b><span>${label}</span></div>`;
  const up = (result: { ok: boolean; ms: number } | null, where: string) =>
    result === null ? html`<span class="muted">not set (AUTH_URL)</span>` : result.ok ? html`${badge("Answering", "good")} <span class="muted small">${where}, ${result.ms} ms</span>` : html`${badge("Not answering", "bad")} <span class="muted small">${where}</span>`;
  return {
    title: "Overview",
    at: "/",
    body: html`<h1>Overview</h1>
<div class="grid">
${stat(counts.people, "people", "/people")}
${stat(counts.newPeople, "joined in the last 7 days")}
${stat(counts.posts, "posts up", "/posts")}
${stat(counts.newPosts, "posted in the last 7 days")}
${stat(counts.clips, "clips up", "/posts?show=clips")}
${stat(counts.replies, "replies up", "/posts?show=replies")}
${stat(counts.openFlags, "flags waiting", "/flags")}
${stat(counts.newFeedback, "new feedback", "/feedback")}
${stat(counts.takenDown, "taken down by moderators", "/posts?show=down")}
${stat(counts.conversations, "private conversations")}
</div>
<h2>The site</h2>
<div class="card"><dl class="facts">
<dt>On this computer</dt><dd>${up(sys.site, sys.local)}</dd>
<dt>From the internet</dt><dd>${up(sys.world, sys.online ?? "")}</dd>
<dt>Database</dt><dd>${sys.file} <span class="muted small">(${megabytes(sys.size)})</span></dd>
<dt>Background work</dt><dd>${jobs.queued} waiting, ${jobs.running} running, ${jobs.failed > 0 ? badge(`${jobs.failed} failed`, "bad") : "none failed"}</dd>
</dl>
${sys.failed.length > 0
  ? html`<details><summary>The latest work that failed</summary><table><thead><tr><th>When</th><th>What</th><th>Tries</th><th>Error</th></tr></thead><tbody>${sys.failed.map(
      (job) => html`<tr><td class="small">${job.finishedAt ?? ""}</td><td>${job.type}</td><td>${job.attempts}</td><td class="small">${excerpt(job.lastError, 200)}</td></tr>`,
    )}</tbody></table></details>`
  : ""}
</div>
<div class="two">
<section><h2>Newest posts</h2>${postTable(seen.latestPosts)}</section>
<section>
<h2>Newest people</h2>
${seen.latestPeople.length === 0 ? nothing() : html`<table><tbody>${seen.latestPeople.map((person) => html`<tr><td>${who(person)}${person.role !== "USER" ? html` ${badge(ROLE_LABEL[person.role], "good")}` : ""}<div class="muted small">${person.displayName ?? ""}</div></td><td class="small">${person.createdAt}</td></tr>`)}</tbody></table>`}
<h2>Waiting longest</h2>
${seen.oldestFlags.length === 0 ? nothing("No flags are waiting.") : html`<table><tbody>${seen.oldestFlags.map((flag) => html`<tr><td>${badge(FLAG_LABEL(flag.kind), "warn")}<div class="small">${excerpt(flag.reason, 80)}</div></td><td class="small">${flag.createdAt}</td></tr>`)}</tbody></table><p class="small"><a href="/flags">Decide them</a></p>`}
</section>
</div>`,
  };
}

// ---------------------------------------------------------------- Flags

export function flagsPage(list: Rows<typeof data.flags>, show: "open" | "decided", token: string): Body {
  const card = (flag: Rows<typeof data.flags>[number]) => {
    let target: Html;
    let uphold = "Uphold: take the post down";
    let audience = "It is public, on the record of decisions.";
    if (flag.post) {
      // (false or misleading: never taken down; upheld, the reason is shown with the post as context)
      if (flag.kind === "MISLEADING") {
        uphold = "Uphold: show the reason with the post, as context";
        audience = "It is public: shown with the post, and on the record of decisions.";
      }
      const picture = flag.post.media[0];
      target = html`<div class="row">${picture && picture.kind === "IMAGE" ? html`<img class="thumb" src="/media/${picture.id}" alt="">` : ""}<div>Post by ${who(flag.post.author)}: <a href="/posts/${flag.post.id}">${excerpt(flag.post.headline || flag.post.body, 120) || "(no words)"}</a>${flag.post.removedAt ? html` ${badge("Already down", "plain")}` : ""}</div></div>`;
    } else if (flag.message) {
      uphold = "Uphold: remove the message";
      audience = "The person who reported it is told the decision and this reason; it is not public.";
      target = html`<div class="card"><p class="small muted">A private message from ${who(flag.message.sender)}, sent ${flag.message.createdAt}, reported by someone in its conversation. Only this message is shown, never the rest of the conversation.</p>
${flag.message.removedAt ? html`<p>${badge("Removed", "plain")}</p>` : html`<p class="quote">${flag.message.body}</p>${flag.message.sharedUrl ? html`<p class="small">Shared link: ${flag.message.sharedUrl}</p>` : ""}${flag.message.media ? mediaOf([flag.message.media]) : ""}`}</div>`;
    } else if (flag.factCheck) {
      uphold = "Uphold: withdraw the analysis";
      target = html`<div>The AI's analysis of the claim <a href="/posts/${flag.factCheck.claim.postId}">“${excerpt(flag.factCheck.claim.text, 140)}”</a>, rated ${badge(lower(flag.factCheck.rating), "plain")}${flag.factCheck.supersededAt ? html` ${badge("Already withdrawn", "plain")}` : ""}</div>`;
    } else {
      target = html`<p class="muted">What it was about is gone.</p>`;
    }
    return html`<article class="card">
<div class="row">${badge(FLAG_LABEL(flag.kind), flag.kind === "BREAKDOWN_WRONG" ? "plain" : "bad")} ${flagStatus(flag.status)} <span class="muted small">Raised by ${who(flag.raisedBy)}, ${flag.createdAt}</span></div>
<p class="quote">${flag.reason}</p>
${target}
${flag.status === "OPEN"
  ? form(
      `/flags/${flag.id}/decide`,
      token,
      html`<label for="why-${flag.id}">The decision's reason</label>
<textarea id="why-${flag.id}" name="resolution" required minlength="10" maxlength="1000" placeholder="A sentence or two. ${audience}"></textarea>
<div class="row"><button class="stop" name="decision" value="uphold">${uphold}</button><button name="decision" value="reject">Not upheld</button></div>`,
    )
  : html`<p class="small">Decided by ${who(flag.resolvedBy)}${flag.resolvedAt ? html`, ${flag.resolvedAt}` : ""}:</p><p class="quote">${flag.resolution ?? ""}</p>`}
</article>`;
  };
  return {
    title: "Flags",
    at: "/flags",
    body: html`<h1>Flags</h1>
${tabs([
  { href: "/flags", label: "Waiting", current: show === "open" },
  { href: "/flags?show=decided", label: "Decided", current: show === "decided" },
])}
${list.length === 0 ? nothing(show === "open" ? "No flags are waiting." : "No flags have been decided yet.") : list.map(card)}`,
  };
}

// ---------------------------------------------------------------- Posts

export function postsPage(list: Rows<typeof data.posts>, show: data.PostShow, query: string): Body {
  const tab = (value: data.PostShow, label: string) => ({ href: `/posts${value === "posts" ? "" : `?show=${value}`}`, label, current: show === value });
  return {
    title: "Posts",
    at: "/posts",
    body: html`<h1>Posts</h1>
${tabs([tab("posts", "Posts"), tab("replies", "Replies"), tab("clips", "Clips"), tab("down", "Taken down or deleted")])}
<form method="get" action="/posts" class="row">${show === "posts" ? "" : html`<input type="hidden" name="show" value="${show}">`}<input type="search" name="q" value="${query}" placeholder="Words in a post, or a username" aria-label="Search the posts"><button>Search</button></form>
<div class="space">${postTable(list)}</div>
${list.length >= 200 ? html`<p class="muted small">The newest 200 are shown. Search to find older ones.</p>` : ""}`,
  };
}

export function postPage(post: NonNullable<Rows<typeof data.post>>, token: string, publicSite: string | null): Body {
  const live = !post.removedAt;
  const thread = post.rootId ?? post.id;
  const place = post.location ? [post.location.name, post.location.region, post.location.country].filter(Boolean).join(", ") : null;
  let action: Html;
  if (live) {
    action = html`<div class="card danger"><h3>Take it down</h3>
${form(
  `/posts/${post.id}/take-down`,
  token,
  html`<label for="kind">Which rule it breaks</label>
<select id="kind" name="kind" required>${REMOVAL_REASONS.map((reason) => html`<option value="${reason}">${REMOVAL_LABEL[reason]}</option>`)}</select>
<label for="why">What is wrong with it</label>
<textarea id="why" name="resolution" required minlength="10" maxlength="1000" placeholder="A sentence or two. It is public, and its author is told."></textarea>
<div class="row"><button class="stop">Take it down</button></div>
<p class="small muted">Only for these four reasons: a post is never taken down for the view it takes. It goes on the public record.</p>`,
)}</div>`;
  } else if (post.removalReason) {
    action = html`<div class="card"><h3>Taken down</h3>
<p>${badge(REMOVAL_LABEL[post.removalReason as RemovalReason] ?? post.removalReason, "bad")} by ${who(post.removedBy)}, ${post.removedAt ?? ""}</p>
${post.removalNote ? html`<p class="quote">${post.removalNote}</p>` : ""}
${form(
  `/posts/${post.id}/restore`,
  token,
  html`<label for="back">Why it goes back up</label>
<textarea id="back" name="resolution" required minlength="10" maxlength="1000" placeholder="A sentence or two. Its author is told."></textarea>
<div class="row"><button class="go">Put it back up</button></div>`,
)}</div>`;
  } else {
    action = html`<div class="card"><h3>Deleted by its author</h3><p class="small">It stays deleted: only a post a moderator took down can be put back.</p></div>`;
  }
  return {
    title: post.headline || "A post",
    at: "/posts",
    body: html`<p class="small"><a href="/posts">Posts</a></p>
<h1>${post.headline || `${postKind(post)} by @${post.author.username ?? "someone"}`}</h1>
<div class="two">
<section>
<div class="card"><p class="quote">${post.body}</p>${mediaOf(post.media)}</div>
<h2>Claims</h2>
${post.claims.length === 0
  ? nothing("No claims marked.")
  : post.claims.map(
      (claim) => html`<div class="card"><div class="row">${badge(lower(claim.status), CLAIM_TONE[claim.status] ?? "plain")}</div><p class="quote">${claim.text}</p>
${claim.evidence.length === 0 ? html`<p class="small muted">No evidence attached.</p>` : html`<ul class="small">${claim.evidence.map((item) => html`<li>${item.url ? outLink(item.url, item.title || item.url) : item.mediaId ? html`<a href="/media/${item.mediaId}">A file</a>` : lower(item.type)} <span class="muted">from ${who(item.submittedBy)}</span></li>`)}</ul>`}</div>`,
    )}
${post.revisions.length > 0 ? html`<details><summary>Earlier wordings (${post.revisions.length})</summary>${post.revisions.map((revision) => html`<div class="card"><p class="small muted">Replaced ${revision.replacedAt}</p>${revision.headline ? html`<h3>${revision.headline}</h3>` : ""}<p class="quote">${revision.body}</p></div>`)}</details>` : ""}
</section>
<aside>
<div class="card"><dl class="facts">
<dt>By</dt><dd>${who(post.author)}</dd>
<dt>What</dt><dd>${postKind(post)}</dd>
<dt>Posted</dt><dd>${post.createdAt}</dd>
${post.eventAt ? html`<dt>Happened</dt><dd>${post.eventAt}</dd>` : ""}
${post.editedAt ? html`<dt>Edited</dt><dd>${post.editedAt}</dd>` : ""}
${place ? html`<dt>Place</dt><dd>${place}</dd>` : ""}
${post.preciseLocationOptIn && post.preciseLatitude !== null ? html`<dt>Exact spot</dt><dd>${post.preciseLabel || html`<span class="muted">not yet put into words</span>`} <span class="muted small">(the reporter chose to share it)</span></dd>` : ""}
<dt>Replies</dt><dd>${post._count.replies}</dd>
${post.parentId ? html`<dt>In reply to</dt><dd><a href="/posts/${post.parentId}">the post above it</a></dd>` : ""}
<dt>State</dt><dd>${postState(post)}</dd>
${live && publicSite ? html`<dt>On the site</dt><dd><a href="${publicSite}/post/${thread}${post.rootId ? `#post-${post.id}` : ""}" rel="noreferrer noopener">Open it</a></dd>` : ""}
</dl></div>
${action}
<h2>Flags on it</h2>
${post.flags.length === 0 ? nothing("None.") : post.flags.map((flag) => html`<div class="card"><div class="row">${badge(FLAG_LABEL(flag.kind), "plain")} ${flagStatus(flag.status)}</div><p class="small">From ${who(flag.raisedBy)}, ${flag.createdAt}</p><p class="quote small">${flag.reason}</p>${flag.resolution ? html`<p class="small">Decision${flag.resolvedBy ? html` by ${who(flag.resolvedBy)}` : ""}: ${flag.resolution}</p>` : flag.status === "OPEN" ? html`<p class="small"><a href="/flags">Decide it</a></p>` : ""}</div>`)}
</aside>
</div>`,
  };
}

// ---------------------------------------------------------------- People

export function peoplePage(list: Rows<typeof data.people>, query: string): Body {
  return {
    title: "People",
    at: "/people",
    body: html`<h1>People</h1>
<form method="get" action="/people" class="row"><input type="search" name="q" value="${query}" placeholder="A username, a name or an email address" aria-label="Search for people"><button>Search</button></form>
<div class="space">${list.length === 0
      ? nothing("Nobody found.")
      : html`<table><thead><tr><th>Person</th><th>Email</th><th>Role</th><th>Joined</th><th>Last here</th><th>Posts</th><th>Flags raised</th></tr></thead><tbody>${list.map(
          (person) => html`<tr><td>${who(person)}<div class="muted small">${person.displayName ?? ""}</div></td><td class="small">${person.email}</td><td>${person.role === "USER" ? html`<span class="muted">Member</span>` : badge(ROLE_LABEL[person.role], "good")}</td><td class="small">${person.createdAt}</td><td class="small">${person.lastActiveAt ?? html`<span class="muted">never</span>`}</td><td>${person._count.posts}</td><td>${person._count.flagsRaised}</td></tr>`,
        )}</tbody></table>`}</div>`,
  };
}

export function personPage(detail: NonNullable<Rows<typeof data.personDetail>>, token: string, isActingAdmin: boolean): Body {
  const { user, latestPosts, flagsOnTheirPosts, flagsTheyRaised } = detail;
  const flagTable = (rows: typeof flagsOnTheirPosts) =>
    rows.length === 0
      ? nothing("None.")
      : html`<table><thead><tr><th>When</th><th>Flag</th><th>State</th><th>Reason</th></tr></thead><tbody>${rows.map(
          (flag) => html`<tr><td class="small">${flag.createdAt}</td><td>${flag.postId ? html`<a href="/posts/${flag.postId}">${FLAG_LABEL(flag.kind)}</a>` : FLAG_LABEL(flag.kind)}</td><td>${flagStatus(flag.status)}</td><td class="small">${excerpt(flag.reason, 120)}</td></tr>`,
        )}</tbody></table>`;
  const signsIn = user.accounts.length > 0 ? user.accounts.map((account) => (account.provider === "google" ? "Google" : account.provider === "apple" ? "Apple" : account.provider)).join(", ") : "An emailed link";
  return {
    title: `@${user.username ?? "someone"}`,
    at: "/people",
    body: html`<p class="small"><a href="/people">People</a></p>
<h1>@${user.username ?? "(no username yet)"}</h1>
<div class="two">
<section>
<div class="card"><dl class="facts">
<dt>Name</dt><dd>${user.displayName ?? html`<span class="muted">none given</span>`}</dd>
<dt>Email</dt><dd>${user.email}</dd>
<dt>Role</dt><dd>${ROLE_LABEL[user.role]}</dd>
<dt>Check mark</dt><dd>${user.verifiedAs ? html`Verified as ${user.verifiedAs}` : html`<span class="muted">none</span>`}</dd>
<dt>Signs in with</dt><dd>${signsIn}</dd>
<dt>Joined</dt><dd>${user.createdAt}</dd>
<dt>Last here</dt><dd>${user.lastActiveAt ?? html`<span class="muted">never</span>`}</dd>
<dt>Finished setting up</dt><dd>${user.onboardedAt ?? html`<span class="muted">not yet</span>`}</dd>
<dt>Agreed to the terms</dt><dd>${user.termsAcceptedAt ? html`${user.termsAcceptedAt} <span class="muted small">(version of ${user.termsVersion ?? "?"})</span>` : html`<span class="muted">not yet</span>`}</dd>
<dt>Their place</dt><dd>${user.homeLocation?.name ?? html`<span class="muted">none</span>`}</dd>
<dt>Messages from</dt><dd>${lower(user.messagesFrom)}</dd>
<dt>Found in search</dt><dd>${user.searchable ? "Yes" : "No"}</dd>
<dt>Posts and replies</dt><dd>${user._count.posts}</dd>
<dt>Followers</dt><dd>${user._count.followers} <span class="muted small">(following ${user._count.following})</span></dd>
<dt>Messages sent</dt><dd>${user._count.messagesSent} <span class="muted small">(never shown here)</span></dd>
<dt>Blocked by</dt><dd>${user._count.blockedBy} ${user._count.blockedBy === 1 ? "person" : "people"}</dd>
<dt>Signed in on</dt><dd>${user._count.sessions} ${user._count.sessions === 1 ? "device" : "devices"}</dd>
</dl>${user.bio ? html`<p class="quote">${user.bio}</p>` : ""}</div>
<h2>Their posts</h2>${postTable(latestPosts, false)}
<h2>Flags on their posts</h2>${flagTable(flagsOnTheirPosts)}
<h2>Flags they raised</h2>${flagTable(flagsTheyRaised)}
</section>
<aside>
<div class="card"><h3>Role</h3>
${form(
  `/people/${user.id}/role`,
  token,
  html`<select name="role" aria-label="Role">${(["USER", "MODERATOR", "ADMIN"] as const).map((role) => html`<option value="${role}"${role === user.role ? new Html(" selected") : ""}>${ROLE_LABEL[role]}</option>`)}</select>
<div class="row"><button class="go">Save</button></div>
<p class="small muted">A moderator decides flags on the site. An administrator also reads feedback.</p>`,
)}</div>
<div class="card"><h3>Check mark</h3>
${form(
  `/people/${user.id}/verify`,
  token,
  html`<label for="verified-as">Verified as (empty: no check mark)</label>
<input id="verified-as" type="text" name="as" maxlength="80" value="${user.verifiedAs ?? ""}" placeholder="Reporter at the Star Tribune">
<div class="row"><button class="go">Save</button></div>
<p class="small muted">Shown beside their name, and in words on their profile. Give it only once you have confirmed who runs the account. Changing their display name takes it away.</p>`,
)}</div>
<div class="card"><h3>Sign out everywhere</h3><p class="small muted">Ends their ${user._count.sessions} ${user._count.sessions === 1 ? "session" : "sessions"}. They can sign in again.</p>
${form(`/people/${user.id}/sign-out`, token, html`<button>Sign them out</button>`)}</div>
${isActingAdmin
  ? html`<div class="card"><h3>This is you</h3><p class="small muted">The portal acts as this account, so it cannot be deleted from here.</p></div>`
  : html`<div class="card danger"><h3>Delete the account</h3><p class="small">Removes them and everything they made, for good: posts and replies, claims, evidence, uploads, likes, follows and the flags they raised. It cannot be undone.</p>
${form(
  `/people/${user.id}/delete`,
  token,
  html`<label for="confirm">Type ${user.username ? html`<b>${user.username}</b>` : html`<b>delete</b>`} to confirm</label>
<input id="confirm" type="text" name="confirm" autocomplete="off" required>
<div class="row"><button class="stop">Delete the account</button></div>`,
)}</div>`}
</aside>
</div>`,
  };
}

// ---------------------------------------------------------------- Requests from authorities

const options = (words: Record<string, string>, chosen?: string) => Object.entries(words).map(([value, label]) => html`<option value="${value}"${value === chosen ? new Html(" selected") : ""}>${label}</option>`);

export function requestsPage(list: Rows<typeof data.authorityRequests>, counts: Awaited<ReturnType<typeof requestCounts>>, token: string, published: boolean): Body {
  return {
    title: "Requests",
    at: "/requests",
    body: html`<h1>Requests from authorities</h1>
<p class="muted">Only what can be counted is kept: never who or what it concerned. ${published ? "The counts are on the public transparency report." : "The counts are not public until a lawyer has cleared them (PUBLISH_AUTHORITY_REQUESTS)."} Before answering one, speak to a lawyer. Some orders limit what may be said of them.</p>
<div class="card"><h3>Write one down</h3>
${form("/requests", token, html`<label>The day it arrived <input type="date" name="receivedOn" required></label>
<label>From <select name="source" required>${options(SOURCE_WORDS)}</select></label>
<label>Asking <select name="kind" required>${options(KIND_WORDS)}</select></label>
<button class="go">Write it down</button>`)}
</div>
<p class="small">${counts.all} in all.</p>
${list.length === 0
  ? nothing("None so far.")
  : html`<table>
<thead><tr><th>Arrived</th><th>From</th><th>Asking</th><th>How it ended</th></tr></thead>
<tbody>${list.map(
      (item) => html`<tr>
<td class="small">${item.receivedAt.toISOString().slice(0, 10)}</td>
<td>${SOURCE_WORDS[item.source as RequestSource] ?? item.source}</td>
<td>${KIND_WORDS[item.kind as RequestKind] ?? item.kind}</td>
<td>${form(`/requests/${item.id}`, token, html`<select name="outcome">${options(OUTCOME_WORDS, item.outcome)}</select> <button>Save</button>`)}</td>
</tr>`,
    )}</tbody>
</table>`}`,
  };
}

// ---------------------------------------------------------------- Feedback

export function feedbackPage(list: FeedbackRows, show: "new" | "done", token: string): Body {
  return {
    title: "Feedback",
    at: "/feedback",
    body: html`<h1>Feedback</h1>
${tabs([
  { href: "/feedback", label: "New", current: show === "new" },
  { href: "/feedback?show=done", label: "Dealt with", current: show === "done" },
])}
${list.length === 0
  ? nothing(show === "new" ? "Nothing new." : "Nothing dealt with yet.")
  : list.map(
      (item) => html`<article class="card">
<div class="row">${badge(FEEDBACK_KIND_LABEL[item.kind as FeedbackKind] ?? item.kind, item.kind === "PROBLEM" ? "bad" : "plain")} <span class="muted small">${item.createdAt}, from ${item.user ? html`@${item.user.username ?? "someone"}` : "a visitor"}, ${item.fromApp ? "in the app" : "on the website"}${item.page ? html`, on ${item.page}` : ""}</span></div>
<p class="quote">${item.message}</p>
${item.replyTo ? html`<p class="small">Answer at: <a href="mailto:${item.replyTo}">${item.replyTo}</a></p>` : ""}
<div class="row">
${form(`/feedback/${item.id}`, token, html`<input type="hidden" name="what" value="${show === "new" ? "done" : "reopen"}"><input type="hidden" name="show" value="${show}"><button class="go">${show === "new" ? "Dealt with" : "Not dealt with after all"}</button>`)}
${form(`/feedback/${item.id}`, token, html`<input type="hidden" name="what" value="delete"><input type="hidden" name="show" value="${show}"><button>Delete</button>`)}
</div>
</article>`,
    )}`,
  };
}

export const notFoundPage = (): Body => ({ title: "Not here", at: "", body: html`<h1>Not here</h1><p>That is not a page of the portal, or what it showed is gone.</p><p><a href="/">Overview</a></p>` });
