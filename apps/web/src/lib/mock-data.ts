/** The ticket and person shapes the console draws, with desk and status labels. No records live here (the name is historical). */

export type Desk = "support" | "field" | "dev";
export type Priority = 1 | 2 | 3;
export type TicketStatus = "new" | "in_progress" | "waiting" | "third_party" | "en_route" | "on_site" | "in_review" | "released" | "done";

/** The five priorities used by real tickets (the demo data only has P1–P3). */
export type Level = "immediate" | "urgent" | "high" | "medium" | "low";

/** Statuses that mean the job is finished. */
export const CLOSED_STATUSES: TicketStatus[] = ["released", "done"];
export const isClosed = (s: TicketStatus) => CLOSED_STATUSES.includes(s);

export type Person = {
  id: string;
  name: string;
  initials: string;
  role: string;
  /** Hue for the avatar's tint — taken from the brand ramps, not the desk colours */
  tint: "forest" | "sand" | "moss" | "clay";
  /** Their profile photo (/api/avatar/<id>?v=…), when they've added one. */
  photo?: string | null;
};

export type Ticket = {
  id: string;
  code: string;
  desk: Desk;
  priority: Priority;
  title: string;
  client?: string;
  site?: string;
  asset?: string;
  status: TicketStatus;
  assignee: string;
  /** Minutes left on the SLA; negative means breached */
  slaMinutesLeft?: number;
  /** SLA target in minutes, for the meter */
  slaTotal?: number;
  /** Road distance of the assigned trip, km */
  km?: number;
  pr?: string;
  openedAgo: string;
  needsYou?: boolean;
  /** When it was logged: local time, no zone. The demo's "today" is 2026-11-25. */
  openedAt: string;
  closedAt?: string;
  /** Who logged it. Customers never use the system; operations log their calls. */
  loggedBy: string;
  /** The customer's contact person for this job */
  contact?: string;
  description: string;
  /** Closed tickets: whether the SLA was met, and by how many minutes (spare, or over) */
  slaResult?: { met: boolean; marginMin: number };
  /** Waiting on someone outside the company (an ISP, supplier, vendor). The SLA clock is paused. */
  thirdParty?: { name: string; ref: string; since: string };
  /* Real tickets only (from the database): */
  /** The five-level priority, when known. */
  level?: Level;
  category?: string;
  /** Everyone on the ticket, lead first. */
  team?: string[];
  /** The SLA due time and pause, as epoch ms, for second-by-second countdowns. */
  dueAtMs?: number;
  pausedAtMs?: number;
  number?: number;
  /** Waiting on the client or a third party: who, their reference, since when. */
  waiting?: { kind: "client" | "third_party"; on?: string; ref?: string; sinceMs: number };
  /** Every pause so far (third parties, time spent closed), in minutes. */
  pausedTotalMin?: number;
  resolution?: string;
  closedBy?: string;
  closedAtMs?: number;
  createdAtMs?: number;
  reopenCount?: number;
  reopenedAtMs?: number;
  /** The client record, site and the contact who called (real tickets). */
  clientId?: string;
  siteId?: string;
  contactId?: string;
  contactInfo?: { name: string; role?: string; phone?: string; email?: string };
  siteInfo?: { address?: string; access?: string };
  assetId?: string;
  assetInfo?: { name: string; makeModel?: string; serial?: string; health: "ok" | "watch" | "fault" };
  /** Private (2026-12-08): only whoever logged it, its team and `viewers` can open it. */
  private?: boolean;
  /** The people picked to see a private ticket (besides whoever logged it and its team). */
  viewers?: string[];
};

export const tenant = {
  name: "Netstream Integrated Solutions",
  plan: "Business",
  subdomain: "netstream",
};

export const deskMeta: Record<Desk, { label: string; noun: string; color: string }> = {
  support: { label: "Support", noun: "Customer calls", color: "var(--color-desk-support)" },
  field: { label: "Field", noun: "Site visits", color: "var(--color-desk-field)" },
  dev: { label: "Dev", noun: "Bugs & releases", color: "var(--color-desk-dev)" },
};

export const statusMeta: Record<TicketStatus, { label: string }> = {
  new: { label: "New" },
  in_progress: { label: "In progress" },
  waiting: { label: "Waiting on client" },
  third_party: { label: "Waiting on third party" },
  en_route: { label: "On the way" },
  on_site: { label: "On site" },
  in_review: { label: "PR in review" },
  released: { label: "Fix released" },
  done: { label: "Signed off" },
};
