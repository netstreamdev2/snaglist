/**
 * Demo dev board: bugs and features from issue to release, each linked to
 * GitHub (issue, branch, pull request, CI). Customer-reported bugs carry
 * the support ticket they came from. Real data will come from the GitHub
 * integration; the shape is the same.
 */
import type { Priority } from "./mock-data";

export type DevStage = "backlog" | "doing" | "review" | "ready" | "released";
export type Ci = "passing" | "failing" | "running" | "none";
export type PrState = "draft" | "open" | "changes" | "approved" | "merged";

export type DevItem = {
  id: string;
  code: string;
  title: string;
  kind: "bug" | "feature" | "chore";
  priority: Priority;
  /** Who reported it, when a customer did (through a logged call) */
  client?: string;
  /** The support ticket it came from */
  ticketCode?: string;
  stage: DevStage;
  assignee: string;
  reviewers: string[];
  issue: number;
  branch?: string;
  pr?: { number: number; state: PrState; additions: number; deletions: number; comments: number };
  ci: Ci;
  /** How long it has sat in its current column */
  inStageFor: string;
  /** Something outside the team it's waiting for */
  blockedBy?: string;
  /** Version it shipped in */
  release?: string;
  description: string;
};

export const STAGES: { key: DevStage; label: string; hint: string; limit?: number }[] = [
  { key: "backlog", label: "Backlog", hint: "Triaged, not started" },
  { key: "doing", label: "In progress", hint: "A branch is open", limit: 3 },
  { key: "review", label: "In review", hint: "Pull request and CI", limit: 4 },
  { key: "ready", label: "Ready to ship", hint: "Merged, waiting for the release" },
  { key: "released", label: "Released", hint: "Live, customer told" },
];

export const nextRelease = { version: "v1.8.0", window: "Thu 27 Nov, 10:00" };

export const devItems: DevItem[] = [
  {
    id: "d-1046",
    code: "SNG-1046",
    title: "CSV import trims leading zeros from account numbers",
    kind: "bug",
    priority: 2,
    client: "Brightside Dental",
    stage: "backlog",
    assignee: "u-chris",
    reviewers: [],
    issue: 491,
    ci: "none",
    inStageFor: "1d",
    description: "Account numbers like 00418 import as 418, so billing can't match them. Treat the column as text, not a number.",
  },
  {
    id: "d-212",
    code: "DEV-212",
    title: "Dark mode for the technician app",
    kind: "feature",
    priority: 3,
    stage: "backlog",
    assignee: "u-kabelo",
    reviewers: [],
    issue: 488,
    ci: "none",
    inStageFor: "4d",
    description: "Technicians working in plant rooms and at night asked for a darker app. Same palette, inverted.",
  },
  {
    id: "d-215",
    code: "DEV-215",
    title: "Upgrade staging to Postgres 17",
    kind: "chore",
    priority: 3,
    stage: "backlog",
    assignee: "u-kabelo",
    reviewers: [],
    issue: 493,
    ci: "none",
    inStageFor: "6h",
    description: "Match production's Postgres version on staging before the next migration batch.",
  },
  {
    id: "d-1044",
    code: "SNG-1044",
    title: "Stock sync fails with 502 from the supplier API",
    kind: "bug",
    priority: 2,
    client: "Oakridge Logistics",
    ticketCode: "SNG-1044",
    stage: "doing",
    assignee: "u-chris",
    reviewers: ["u-anika"],
    issue: 487,
    branch: "fix/stocklink-retry",
    ci: "passing",
    inStageFor: "1d",
    blockedBy: "StockLink outage",
    description: "Our retries work, but a long supplier outage leaves the sync half done. Add a resumable checkpoint so the next run picks up where it stopped.",
  },
  {
    id: "d-1047",
    code: "SNG-1047",
    title: "Signature pad freezes on older Android phones",
    kind: "bug",
    priority: 1,
    client: "Field team",
    stage: "doing",
    assignee: "u-anika",
    reviewers: ["u-chris"],
    issue: 494,
    branch: "fix/signature-pad-android",
    ci: "running",
    inStageFor: "3h",
    description: "On Android 11 and older the sign-off pad stops drawing after a few strokes, so customers can't sign. Canvas is being resized on every stroke.",
  },
  {
    id: "d-210",
    code: "DEV-210",
    title: "Export kilometre report to Excel",
    kind: "feature",
    priority: 2,
    stage: "doing",
    assignee: "u-chris",
    reviewers: ["u-anika"],
    issue: 485,
    branch: "feat/km-export",
    pr: { number: 486, state: "draft", additions: 214, deletions: 12, comments: 1 },
    ci: "passing",
    inStageFor: "2d",
    description: "Finance wants the monthly kilometres per technician and per client as a spreadsheet for claims.",
  },
  {
    id: "d-1039",
    code: "SNG-1039",
    title: "Invoice export times out over 5,000 rows",
    kind: "bug",
    priority: 2,
    client: "Oakridge Logistics",
    ticketCode: "SNG-1039",
    stage: "review",
    assignee: "u-anika",
    reviewers: ["u-chris"],
    issue: 480,
    branch: "fix/invoice-export-stream",
    pr: { number: 482, state: "open", additions: 96, deletions: 41, comments: 3 },
    ci: "running",
    inStageFor: "5h",
    description: "Stream the export in pages instead of building it in memory. Tested with 40,000 rows.",
  },
  {
    id: "d-208",
    code: "DEV-208",
    title: "Pause the SLA while waiting on a third party",
    kind: "feature",
    priority: 2,
    stage: "review",
    assignee: "u-chris",
    reviewers: ["u-anika"],
    issue: 476,
    branch: "feat/sla-pause",
    pr: { number: 484, state: "approved", additions: 312, deletions: 58, comments: 6 },
    ci: "passing",
    inStageFor: "1d",
    description: "New status 'Waiting on third party'. The SLA clock stops while an ISP, supplier or vendor has the ball, and restarts when it comes back.",
  },
  {
    id: "d-211",
    code: "DEV-211",
    title: "Map pins overlap at low zoom",
    kind: "bug",
    priority: 3,
    stage: "review",
    assignee: "u-anika",
    reviewers: ["u-chris"],
    issue: 489,
    branch: "fix/map-pin-overlap",
    pr: { number: 490, state: "changes", additions: 58, deletions: 9, comments: 4 },
    ci: "failing",
    inStageFor: "2d",
    description: "Rosebank sites sit on top of each other when zoomed out. Group nearby pins into a count until you zoom in.",
  },
  {
    id: "d-206",
    code: "DEV-206",
    title: "Rotate the Supabase service key",
    kind: "chore",
    priority: 2,
    stage: "ready",
    assignee: "u-chris",
    reviewers: ["u-anika"],
    issue: 477,
    branch: "chore/rotate-service-key",
    pr: { number: 478, state: "merged", additions: 4, deletions: 4, comments: 0 },
    ci: "passing",
    inStageFor: "8h",
    description: "Scheduled rotation. The new key lives only in the deployment environment; nothing in the repo changes but the docs.",
  },
  {
    id: "d-213",
    code: "DEV-213",
    title: "Faster ticket search on large workspaces",
    kind: "feature",
    priority: 3,
    stage: "ready",
    assignee: "u-anika",
    reviewers: ["u-chris"],
    issue: 481,
    branch: "feat/ticket-search-index",
    pr: { number: 483, state: "merged", additions: 140, deletions: 22, comments: 2 },
    ci: "passing",
    inStageFor: "1d",
    description: "Full-text index over title, description, client and contact. Search across 50,000 tickets drops from 1.4s to 60ms.",
  },
  {
    id: "d-1035",
    code: "SNG-1035",
    title: "Login loop after password reset",
    kind: "bug",
    priority: 1,
    client: "Fenwick & Co",
    ticketCode: "SNG-1035",
    stage: "released",
    assignee: "u-anika",
    reviewers: ["u-chris"],
    issue: 474,
    branch: "fix/reset-session",
    pr: { number: 479, state: "merged", additions: 18, deletions: 6, comments: 2 },
    ci: "passing",
    inStageFor: "today",
    release: "v1.7.3",
    description: "A stale session cookie survived the reset. Cleared on reset and covered by a test. Fenwick & Co was notified.",
  },
  {
    id: "d-204",
    code: "DEV-204",
    title: "Road-route kilometres for field trips",
    kind: "feature",
    priority: 2,
    stage: "released",
    assignee: "u-chris",
    reviewers: ["u-anika"],
    issue: 468,
    branch: "feat/road-route-km",
    pr: { number: 475, state: "merged", additions: 402, deletions: 77, comments: 9 },
    ci: "passing",
    inStageFor: "2d",
    release: "v1.7.3",
    description: "Technicians pick the destination on the map; kilometres are the calculated road route. No GPS tracking.",
  },
  {
    id: "d-1025",
    code: "SNG-1025",
    title: "Typo in the invoice PDF footer",
    kind: "bug",
    priority: 3,
    client: "Fenwick & Co",
    ticketCode: "SNG-1025",
    stage: "released",
    assignee: "u-chris",
    reviewers: ["u-anika"],
    issue: 469,
    branch: "fix/vat-footer",
    pr: { number: 470, state: "merged", additions: 1, deletions: 1, comments: 0 },
    ci: "passing",
    inStageFor: "7d",
    release: "v1.7.2",
    description: "Two digits of the VAT number were swapped in the template.",
  },
];
