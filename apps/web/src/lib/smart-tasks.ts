/*
 * Tasks (2026-12-07): what each person should do next.
 *
 * EXACT COPY in apps/web/src/lib/smart-tasks.ts and
 * apps/mobile/src/lib/smart-tasks.ts: keep them identical.
 *
 * Pure functions, no I/O. Each app maps its own records into the small
 * shapes below (TaskTicket, TaskFollowUp, TaskTrip, StoredTask) and gets
 * back the smart tasks it should show, worked out from the person's own
 * work: tickets past or near their SLA, jobs nobody has started, clients
 * and third parties gone quiet, follow-ups coming due, a trip left running,
 * and for admins the desk-wide gaps (nobody on a ticket, SLAs breached).
 *
 * Every smart task has a `key` naming the situation, including what it
 * depends on (a due time, a waiting-since time), so a suggestion someone
 * ticked off or put aside comes back only if that situation changes. What
 * people did with a suggestion lives in the `tasks` table (smart_key).
 * Days are Johannesburg days (UTC+2, no daylight saving).
 */

export type TaskLevel = "immediate" | "urgent" | "high" | "medium" | "low";
export type TaskPriority = "high" | "normal" | "low";

export type TaskTicket = {
  id: string;
  code: string;
  title: string;
  client: string | null;
  clientId: string | null;
  desk: "support" | "field" | "dev";
  /** The app's own status name: both apps' names are understood. */
  status: string;
  level: TaskLevel | null;
  /** Everyone on it, lead first. */
  team: string[];
  loggedBy: string | null;
  createdAtMs: number;
  /** The SLA due time; null when there's none. */
  dueAtMs: number | null;
  /** The SLA clock is stopped (a third party has it). */
  paused: boolean;
  waitingOn: string | null;
  waitingRef: string | null;
  waitingSinceMs: number | null;
};

export type TaskFollowUp = { id: string; clientId: string; clientName: string; summary: string; atMs: number };
export type TaskTrip = { id: string; startedAtMs: number; purpose: string };

/** A row of the tasks table, as both apps read it. */
export type StoredTask = {
  id: string;
  owner: string;
  createdBy: string | null;
  title: string;
  notes: string | null;
  priority: TaskPriority;
  dueAtMs: number | null;
  /** When to push a reminder to the person's phone (once; 2026-12-08). */
  remindAtMs: number | null;
  ticketId: string | null;
  clientId: string | null;
  smartKey: string | null;
  doneAtMs: number | null;
  doneBy: string | null;
  dismissed: boolean;
  createdAtMs: number;
};

export type SmartKind = "breached" | "risk" | "start" | "chase_client" | "chase_third_party" | "follow_up" | "trip" | "assign" | "desk_breached";

/** Where a smart task's button takes you. */
export type SmartTarget = { kind: "ticket"; id: string; code: string } | { kind: "client"; id: string } | { kind: "trip" } | { kind: "tickets"; filter: "unassigned" | "breached" };

export type SmartTask = {
  key: string;
  kind: SmartKind;
  /** What to do, as an instruction. */
  title: string;
  /** What it's about: the ticket or client, in a few words. */
  subject: string;
  /** Why now. */
  why: string;
  /** Minutes until it matters (negative: already late). Lower comes first. */
  urgency: number;
  dueAtMs: number | null;
  ticketId: string | null;
  clientId: string | null;
  target: SmartTarget;
  /** The button's words. */
  cta: string;
  tone: "breach" | "risk" | "forest" | "ochre" | "harbour" | "plum";
};

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const ZONE = 2 * HOUR; // Johannesburg

const CLOSED = new Set(["done", "closed", "released"]);
const WAITING_CLIENT = new Set(["waiting", "waiting_client"]);

export const isOpenTask = (t: TaskTicket) => !CLOSED.has(t.status);

/** "40 min", "3 h", "2 days". */
export function span(ms: number) {
  const m = Math.max(1, Math.round(Math.abs(ms) / MIN));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"}`;
}

/** "14:30" in Johannesburg. */
export function hm(ms: number) {
  return new Date(ms + ZONE).toISOString().slice(11, 16);
}

/** The Johannesburg day of a time, "2026-12-07". */
export const dayOf = (ms: number) => new Date(ms + ZONE).toISOString().slice(0, 10);

/** "today 14:30", "tomorrow 09:00", "Wed 10 Dec 09:00". */
export function whenLabel(ms: number, nowMs: number) {
  const d = dayOf(ms);
  if (d === dayOf(nowMs)) return `today ${hm(ms)}`;
  if (d === dayOf(nowMs + DAY)) return `tomorrow ${hm(ms)}`;
  if (d === dayOf(nowMs - DAY)) return `yesterday ${hm(ms)}`;
  const date = new Date(ms + ZONE);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getUTCDay()];
  const mo = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][date.getUTCMonth()];
  return `${wd} ${date.getUTCDate()} ${mo} ${hm(ms)}`;
}

/** 09:00 Johannesburg, `days` from today (0 = today). For the quick due-date choices. */
export function nineAm(days: number, nowMs: number) {
  const day = dayOf(nowMs + days * DAY);
  return Date.parse(`${day}T09:00:00+02:00`);
}

/** 17:00 Johannesburg today: "by the end of today". */
export function endOfToday(nowMs: number) {
  return Date.parse(`${dayOf(nowMs)}T17:00:00+02:00`);
}

const about = (t: TaskTicket) => [t.code, t.title, t.client].filter(Boolean).join(" · ");
const ticketTarget = (t: TaskTicket): SmartTarget => ({ kind: "ticket", id: t.id, code: t.code });

/**
 * The smart tasks for one person, most urgent first.
 * `drives`: they log trips (a trip left running is theirs to finish).
 */
export function smartTasks(o: { me: string; isAdmin: boolean; tickets: TaskTicket[]; followUps: TaskFollowUp[]; trip: TaskTrip | null; nowMs: number }): SmartTask[] {
  const { me, isAdmin, nowMs } = o;
  const open = o.tickets.filter(isOpenTask);
  const mine = open.filter((t) => t.team.includes(me));
  const out: SmartTask[] = [];

  for (const t of mine) {
    const lead = t.team[0] === me;
    const due = !t.paused && t.dueAtMs !== null ? t.dueAtMs : null;
    const base = { subject: about(t), ticketId: t.id, clientId: t.clientId, target: ticketTarget(t), dueAtMs: due };

    if (due !== null && due < nowMs) {
      out.push({ ...base, key: `breached:${t.id}:${due}`, kind: "breached", title: lead ? "Past its SLA: fix it or tell the client where it stands" : "Past its SLA: help the lead get it done", why: `${span(nowMs - due)} over`, urgency: -Math.round((nowMs - due) / MIN), cta: "Open the ticket", tone: "breach" });
      continue;
    }
    // At risk: the last quarter of the window, at least 30 min and at most 2 h before it's due.
    const window = due !== null ? Math.min(2 * HOUR, Math.max(30 * MIN, (due - t.createdAtMs) / 4)) : 0;
    if (due !== null && due - nowMs <= window) {
      out.push({ ...base, key: `risk:${t.id}:${due}`, kind: "risk", title: "Due soon: finish it, or update it before it's late", why: `due ${hm(due)}, in ${span(due - nowMs)}`, urgency: Math.round((due - nowMs) / MIN), cta: "Open the ticket", tone: "risk" });
      continue;
    }
    if (t.status === "new" && nowMs - t.createdAtMs > 15 * MIN) {
      const field = t.desk === "field";
      out.push({
        ...base,
        key: `start:${t.id}`,
        kind: "start",
        title: field ? "Not started: plan the visit and set off" : "Not started: pick it up",
        why: `logged ${span(nowMs - t.createdAtMs)} ago${due !== null ? `, due ${whenLabel(due, nowMs)}` : ""}`,
        urgency: due !== null ? Math.round((due - nowMs) / MIN) : 8 * 60,
        cta: field ? "Plan it" : "Start it",
        tone: "forest",
      });
      continue;
    }
    if (WAITING_CLIENT.has(t.status) && t.waitingSinceMs !== null && nowMs - t.waitingSinceMs > 2 * DAY) {
      out.push({ ...base, key: `chase_client:${t.id}:${t.waitingSinceMs}`, kind: "chase_client", title: "Chase the client: no answer yet", why: `waiting on them ${span(nowMs - t.waitingSinceMs)}`, urgency: 6 * 60, cta: "Open the ticket", tone: "ochre" });
      continue;
    }
    if (t.status === "third_party" && t.waitingSinceMs !== null && nowMs - t.waitingSinceMs > 3 * DAY) {
      const who = t.waitingOn || "the third party";
      out.push({ ...base, key: `chase_third:${t.id}:${t.waitingSinceMs}`, kind: "chase_third_party", title: `Chase ${who}${t.waitingRef ? ` (ref ${t.waitingRef})` : ""}`, why: `with them ${span(nowMs - t.waitingSinceMs)}, SLA paused`, urgency: 7 * 60, cta: "Open the ticket", tone: "harbour" });
    }
  }

  // Client follow-ups you own: overdue, or due in the next three days.
  for (const f of o.followUps) {
    if (f.atMs - nowMs > 3 * DAY) continue;
    const late = f.atMs < nowMs;
    out.push({
      key: `follow_up:${f.id}:${f.atMs}`,
      kind: "follow_up",
      title: `Follow up with ${f.clientName}`,
      subject: f.summary,
      why: late ? `was due ${whenLabel(f.atMs, nowMs)}` : `due ${whenLabel(f.atMs, nowMs)}`,
      urgency: Math.round((f.atMs - nowMs) / MIN),
      dueAtMs: f.atMs,
      ticketId: null,
      clientId: f.clientId,
      target: { kind: "client", id: f.clientId },
      cta: "Open the client",
      tone: late ? "risk" : "plum",
    });
  }

  // A trip left running for more than eight hours.
  if (o.trip && nowMs - o.trip.startedAtMs > 8 * HOUR) {
    out.push({ key: `trip:${o.trip.id}`, kind: "trip", title: "Finish your trip: type the odometer", subject: o.trip.purpose, why: `on the road since ${whenLabel(o.trip.startedAtMs, nowMs)}`, urgency: 30, dueAtMs: null, ticketId: null, clientId: null, target: { kind: "trip" }, cta: "Finish it", tone: "ochre" });
  }

  // Admins: the desk's gaps.
  if (isAdmin) {
    const nobody = open.filter((t) => t.team.length === 0).sort((a, b) => (a.dueAtMs ?? Infinity) - (b.dueAtMs ?? Infinity));
    if (nobody.length) {
      const first = nobody[0]!;
      out.push({
        key: `assign:${nobody.length}:${first.id}`,
        kind: "assign",
        title: nobody.length === 1 ? "Put someone on this ticket" : `Put someone on ${nobody.length} tickets`,
        subject: nobody.length === 1 ? about(first) : nobody.slice(0, 3).map((t) => t.code).join(", ") + (nobody.length > 3 ? ` and ${nobody.length - 3} more` : ""),
        why: first.dueAtMs !== null ? `${nobody.length === 1 ? "due" : "the first is due"} ${whenLabel(first.dueAtMs, nowMs)}` : "nobody's on it",
        urgency: first.dueAtMs !== null ? Math.round((first.dueAtMs - nowMs) / MIN) : 60,
        dueAtMs: first.dueAtMs,
        ticketId: nobody.length === 1 ? first.id : null,
        clientId: null,
        target: nobody.length === 1 ? ticketTarget(first) : { kind: "tickets", filter: "unassigned" },
        cta: nobody.length === 1 ? "Assign it" : "See them",
        tone: "plum",
      });
    }
    const late = open.filter((t) => !t.team.includes(me) && t.team.length > 0 && !t.paused && t.dueAtMs !== null && t.dueAtMs < nowMs);
    if (late.length) {
      const worst = late.reduce((a, b) => (a.dueAtMs! < b.dueAtMs! ? a : b));
      out.push({
        key: `desk_breached:${late.length}:${worst.id}:${worst.dueAtMs}`,
        kind: "desk_breached",
        title: late.length === 1 ? "A ticket on the desk is past its SLA: check in with the team" : `${late.length} tickets on the desk are past their SLA`,
        subject: late.length === 1 ? about(worst) : late.slice(0, 3).map((t) => t.code).join(", ") + (late.length > 3 ? ` and ${late.length - 3} more` : ""),
        why: `the worst is ${span(nowMs - worst.dueAtMs!)} over`,
        urgency: -Math.round((nowMs - worst.dueAtMs!) / MIN) + 30,
        dueAtMs: worst.dueAtMs,
        ticketId: late.length === 1 ? worst.id : null,
        clientId: null,
        target: late.length === 1 ? ticketTarget(worst) : { kind: "tickets", filter: "breached" },
        cta: late.length === 1 ? "Open the ticket" : "See them",
        tone: "breach",
      });
    }
  }

  return out.sort((a, b) => a.urgency - b.urgency);
}

/** Smart tasks nobody has handled yet: drops any whose key is already in the tasks table (kept, done or put aside). */
export function freshSuggestions(smart: SmartTask[], stored: StoredTask[], me: string) {
  const handled = new Set(stored.filter((s) => s.owner === me && s.smartKey).map((s) => s.smartKey));
  return smart.filter((s) => !handled.has(s.key));
}

/** The groups a person's own open tasks fall into, by when they're due. */
export type Bucket = "overdue" | "today" | "tomorrow" | "week" | "later" | "someday";
export const BUCKETS: { key: Bucket; label: string }[] = [
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Today" },
  { key: "tomorrow", label: "Tomorrow" },
  { key: "week", label: "This week" },
  { key: "later", label: "Later" },
  { key: "someday", label: "No date" },
];

export function bucketOf(dueAtMs: number | null, nowMs: number): Bucket {
  if (dueAtMs === null) return "someday";
  if (dueAtMs < nowMs) return "overdue";
  const d = dayOf(dueAtMs);
  if (d === dayOf(nowMs)) return "today";
  if (d === dayOf(nowMs + DAY)) return "tomorrow";
  if (dueAtMs - nowMs < 7 * DAY) return "week";
  return "later";
}

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, normal: 1, low: 2 };

/** Your open tasks, grouped by when they're due; inside a group, high priority first, then by time. */
export function groupTasks(tasks: StoredTask[], nowMs: number) {
  const groups = new Map<Bucket, StoredTask[]>();
  for (const t of tasks) {
    const b = bucketOf(t.dueAtMs, nowMs);
    groups.set(b, [...(groups.get(b) ?? []), t]);
  }
  return BUCKETS.filter((b) => groups.has(b.key)).map((b) => ({
    ...b,
    tasks: groups.get(b.key)!.sort((x, y) => PRIORITY_RANK[x.priority] - PRIORITY_RANK[y.priority] || (x.dueAtMs ?? Infinity) - (y.dueAtMs ?? Infinity) || x.createdAtMs - y.createdAtMs),
  }));
}

/** A tasks-table row (snake_case, from Supabase) in the shape above. */
export function storedFromRow(r: Record<string, unknown>): StoredTask {
  const ms = (v: unknown) => (typeof v === "string" && v ? Date.parse(v) : null);
  return {
    id: String(r.id),
    owner: String(r.owner),
    createdBy: (r.created_by as string | null) ?? null,
    title: String(r.title ?? ""),
    notes: (r.notes as string | null) ?? null,
    priority: r.priority === "high" || r.priority === "low" ? r.priority : "normal",
    dueAtMs: ms(r.due_at),
    remindAtMs: ms(r.remind_at),
    ticketId: (r.ticket_id as string | null) ?? null,
    clientId: (r.client_id as string | null) ?? null,
    smartKey: (r.smart_key as string | null) ?? null,
    doneAtMs: ms(r.done_at),
    doneBy: (r.done_by as string | null) ?? null,
    dismissed: Boolean(r.dismissed),
    createdAtMs: ms(r.created_at) ?? 0,
  };
}

export const TASK_COLUMNS = "id, owner, created_by, title, notes, priority, due_at, remind_at, ticket_id, client_id, smart_key, done_at, done_by, dismissed, created_at";

/** One line per task for Snag AI's plan: ids it must answer with, and nothing it needs to act on. */
export type PlanItem = { id: string; what: string; about: string; why: string; due: string | null; kind: string; priority: TaskPriority | null };

export function planItems(smart: SmartTask[], open: StoredTask[], nowMs: number): PlanItem[] {
  return [
    ...smart.map((s) => ({ id: `s:${s.key}`, what: s.title, about: s.subject, why: s.why, due: s.dueAtMs !== null ? whenLabel(s.dueAtMs, nowMs) : null, kind: s.kind, priority: null })),
    ...open.map((t) => ({ id: `t:${t.id}`, what: t.title, about: t.notes ?? "", why: "", due: t.dueAtMs !== null ? whenLabel(t.dueAtMs, nowMs) : null, kind: t.smartKey ? "kept" : "task", priority: t.priority })),
  ].slice(0, 40);
}

/** Snag AI's plan for the day: a short brief and the tasks in the order to do them. */
export type DayPlan = { brief: string; steps: { id: string; note: string }[] };
