// The only reasons a post is ever taken down: the published baseline on /rules. (In a file of their own, with nothing
// from the server in it, so that the form for reporting a post can list them in the browser.)

export const REMOVAL_REASONS = ["ILLEGAL_CONTENT", "DOXXING", "CREDIBLE_THREAT", "NAMING_SUSPECTS", "INTIMATE_IMAGE", "COPYRIGHT", "CHILD_SAFETY", "SPAM"] as const;
export type RemovalReason = (typeof REMOVAL_REASONS)[number];

export const REMOVAL_LABEL: Record<RemovalReason, string> = {
  ILLEGAL_CONTENT: "Illegal content",
  DOXXING: "Doxxing (publishing someone's private details)",
  CREDIBLE_THREAT: "A credible threat of violence",
  NAMING_SUSPECTS: "Naming or hunting a suspect",
  INTIMATE_IMAGE: "An intimate image shared without consent",
  COPYRIGHT: "Someone else's work, on their copyright notice",
  CHILD_SAFETY: "The sexual abuse or exploitation of a child",
  SPAM: "Spam",
};

/**
 * A post reported as false or misleading (the owner, 22 October 2026: "give users tools to report misinformation").
 * Never a reason to take it down: its claims are checked again by the fact-check, and a moderator who upholds the
 * report adds context to it, which is shown with it (lib/moderation/index.ts).
 */
export const MISLEADING = "MISLEADING" as const;
export const MISLEADING_LABEL = "False or misleading";
