import type { Kit } from "./kits";
import { color } from "./theme";

/**
 * Tickets: the shared rules for the phone. The database is the source of
 * truth (numbering, SLA due times, who may change what); this file only
 * names and colours things, and reads the SLA clock.
 */

export type Desk = "support" | "field" | "dev";
export type Status = "new" | "in_progress" | "en_route" | "on_site" | "waiting_client" | "third_party" | "done";
export type Priority = "immediate" | "urgent" | "high" | "medium" | "low";

/** Most urgent first. */
export const PRIORITIES: Priority[] = ["immediate", "urgent", "high", "medium", "low"];

export type Ticket = {
  id: string;
  number: number;
  title: string;
  details: string;
  desk: Desk;
  priority: Priority;
  status: Status;
  category: string | null;
  client: string | null;
  site: string | null;
  /** The lead (accountable for the SLA). */
  assignee: string | null;
  /** Everyone on the ticket, lead first. */
  assignees: string[];
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  slaDueAt: string;
  slaPausedAt: string | null;
  closedAt: string | null;
  slaMet: boolean | null;
  /** Waiting on the client or a third party: who, their reference, since when. */
  waitingOn: string | null;
  waitingRef: string | null;
  waitingSince: string | null;
  /** Every pause so far (third parties, time spent closed), in minutes. */
  pausedTotalMin: number;
  resolution: string | null;
  closedBy: string | null;
  reopenedAt: string | null;
  reopenCount: number;
  clientId: string | null;
  siteId: string | null;
  contactId: string | null;
  /** Private: only whoever logged it, the people on it and `viewers` can open it (not even other admins). */
  private: boolean;
  viewers: string[];
};

/** A Postgres interval as PostgREST prints it ("2 days 01:02:03.4", "00:41:10"), in minutes. */
export function intervalMinutes(v: unknown) {
  if (typeof v !== "string" || !v) return 0;
  const days = Number(/(-?\d+) days?/.exec(v)?.[1] ?? 0);
  const t = /(-?)(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(v);
  const clock = t ? (Number(t[2]) * 60 + Number(t[3]) + Number(t[4]) / 60) * (t[1] ? -1 : 1) : 0;
  return days * 1440 + clock;
}

/** May this person move the ticket? Whoever logged it, anyone on it, or an admin. */
export const canMoveTicket = (t: Ticket, me: string | undefined, isAdmin: boolean) => isAdmin || isOn(t, me) || (Boolean(me) && t.createdBy === me);

export const code = (n: number) => `SNG-${n}`;

/** Desks wear the same colours as on the web dashboard. */
export const DESKS: Record<Desk, { label: string; noun: string; kit: Kit }> = {
  support: { label: "Support", noun: "Calls", kit: { name: "Support", bg: "#0d7a57", fg: color.paper, sub: "#b5e3cf", away: "#1f9470" } },
  field: { label: "Field", noun: "Site visits", kit: { name: "Field", bg: "#b8873a", fg: color.paper, sub: "#f6e2bd", away: "#cc9d52" } },
  dev: { label: "Dev", noun: "Bugs", kit: { name: "Dev", bg: "#5b6db5", fg: color.paper, sub: "#cdd5f3", away: "#7383c7" } },
};

export const STATUS: Record<Status, string> = {
  new: "New",
  in_progress: "In progress",
  en_route: "En route",
  on_site: "On site",
  waiting_client: "Waiting on client",
  third_party: "Waiting on third party",
  done: "Closed",
};

/** The statuses that make sense for each desk, in working order. */
export const FLOW: Record<Desk, Status[]> = {
  support: ["new", "in_progress", "waiting_client", "third_party", "done"],
  field: ["new", "en_route", "on_site", "waiting_client", "third_party", "done"],
  dev: ["new", "in_progress", "waiting_client", "third_party", "done"],
};

/**
 * Netstream's five priorities, on a cool-to-hot scale (blue → green → amber → orange → red). The SLA time for each comes from the
 * workspace's policy in the database (sla_policies); these minutes are
 * only the defaults, shown until the policy has loaded.
 */
export const PRIORITY: Record<Priority, { label: string; minutes: number; tone: string }> = {
  immediate: { label: "Immediate", minutes: 60, tone: color.breach },
  urgent: { label: "Urgent", minutes: 240, tone: "#c2410c" },
  high: { label: "High", minutes: 480, tone: color.risk },
  medium: { label: "Medium", minutes: 1440, tone: "#1f7a4d" },
  low: { label: "Low", minutes: 4320, tone: "#2f5d8a" },
};

/** "1h", "4h", "1 day", "3 days", "90m". */
export function duration(minutes: number) {
  if (minutes % 1440 === 0) return minutes === 1440 ? "1 day" : `${minutes / 1440} days`;
  if (minutes % 60 === 0) return `${minutes / 60}h`;
  return minutes > 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

export const isOpen = (t: Ticket) => t.status !== "done";

/** Is this person on the ticket (lead or not)? */
export const isOn = (t: Ticket, id: string | undefined) => Boolean(id) && (t.assignees.includes(id!) || t.assignee === id);

export type SlaState = "ok" | "risk" | "breached" | "paused" | "met" | "missed";

/** Where the SLA clock stands right now. */
export function sla(t: Ticket, now: number): { state: SlaState; msLeft: number; fraction: number } {
  // The SLA window for its priority: logged → due, less every pause.
  const total = Math.max(60e3, new Date(t.slaDueAt).getTime() - new Date(t.createdAt).getTime() - t.pausedTotalMin * 60000);
  const due = new Date(t.slaDueAt).getTime();
  if (t.status === "done") return { state: t.slaMet === false ? "missed" : "met", msLeft: 0, fraction: 0 };
  const at = t.slaPausedAt ? new Date(t.slaPausedAt).getTime() : now;
  const left = due - at;
  const fraction = Math.max(0, Math.min(1, left / total));
  if (t.slaPausedAt) return { state: "paused", msLeft: left, fraction };
  if (left <= 0) return { state: "breached", msLeft: left, fraction: 0 };
  return { state: left < total * 0.25 ? "risk" : "ok", msLeft: left, fraction };
}

export const SLA_COLOR: Record<SlaState, string> = {
  ok: color.ok,
  risk: color.risk,
  breached: color.breach,
  paused: color.ink3,
  met: color.ok,
  missed: color.breach,
};

/** "41m", "3h 12m", "2d 4h", or "12m over". */
export function clock(ms: number) {
  const over = ms < 0;
  const m = Math.floor(Math.abs(ms) / 60000);
  const text = m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
  return over ? `${text} over` : text;
}

export function fromRow(r: Record<string, unknown>): Ticket {
  return {
    id: r.id as string,
    number: r.number as number,
    title: r.title as string,
    details: (r.details as string) ?? "",
    desk: r.desk as Desk,
    priority: (r.priority as Priority) ?? "medium",
    category: (r.category as string | null) ?? null,
    status: r.status as Status,
    client: (r.client as string | null) ?? null,
    site: (r.site as string | null) ?? null,
    assignee: (r.assignee as string | null) ?? null,
    private: r.private === true,
    viewers: ((r.ticket_viewers as { user_id: string }[] | undefined) ?? []).map((v) => v.user_id),
    assignees: ((r.ticket_assignees as { user_id: string; is_lead: boolean }[] | undefined) ?? [])
      .slice()
      .sort((a, b) => Number(b.is_lead) - Number(a.is_lead))
      .map((a) => a.user_id),
    createdBy: (r.created_by as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    slaDueAt: r.sla_due_at as string,
    slaPausedAt: (r.sla_paused_at as string | null) ?? null,
    closedAt: (r.closed_at as string | null) ?? null,
    slaMet: (r.sla_met as boolean | null) ?? null,
    waitingOn: (r.waiting_on as string | null) ?? null,
    waitingRef: (r.waiting_ref as string | null) ?? null,
    waitingSince: (r.waiting_since as string | null) ?? null,
    pausedTotalMin: intervalMinutes(r.sla_paused_total),
    resolution: (r.resolution as string | null) ?? null,
    closedBy: (r.closed_by as string | null) ?? null,
    reopenedAt: (r.reopened_at as string | null) ?? null,
    reopenCount: (r.reopen_count as number | null) ?? 0,
    clientId: (r.client_id as string | null) ?? null,
    siteId: (r.site_id as string | null) ?? null,
    contactId: (r.contact_id as string | null) ?? null,
  };
}
