// What a place's page can show (app/discover/[place]/page.tsx): everything, its local issues, or its reports and footage.
// Here, and not in the page, so that the pages after its first, which come in as it is scrolled (app/feed-actions.tsx),
// show the same.
export const PLACE_KINDS = [
  { key: "all", label: "Everything", types: null },
  { key: "issues", label: "Local issues", types: ["LOCAL_ISSUE"] },
  { key: "reports", label: "Reports and footage", types: ["REPORT", "FOOTAGE"] },
] as const;
