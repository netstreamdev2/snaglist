/*
 * The monthly report's sums, from plain rows (lib/server/reports.ts reads
 * them). A ticket counts as logged in the month it was created and as closed
 * in the month it was last closed. Months are South African months.
 */
export type ReportDesk = "support" | "field" | "dev";
export type ReportTicket = {
  id: string;
  number: number;
  title: string;
  desk: ReportDesk;
  priority: string;
  category: string | null;
  client: string | null;
  status: string;
  createdMs: number;
  closedMs: number | null;
  dueMs: number;
  met: boolean | null;
  /** Minutes the clock stood still (third parties, time spent closed). */
  pausedMin: number;
  team: string[];
  /** When someone first moved it on from New. */
  startedMs: number | null;
};
export type ReportTrip = { personId: string; client: string | null; ticket: string | null; km: number };
export type ReportRating = { ticketId: string; rating: number; atMs: number };

export type Group = { key: string; logged: number; closed: number; sla: number | null; closeMin: number | null };
export type Totals = { logged: number; closed: number; sla: number | null; startMin: number | null; closeMin: number | null; km: number; rating: number | null; ratings: number };
export type Missed = { code: string; title: string; client: string | null; overMin: number };
export type ReportFigures = {
  now: Totals;
  before: Totals;
  months: { month: string; logged: number; closed: number; sla: number | null }[];
  desks: Group[];
  priorities: Group[];
  categories: Group[];
  clients: (Group & { km: number })[];
  people: (Group & { km: number })[];
  missed: Missed[];
};

export const SLA_TARGET = 90;
export const DESK_LABEL: Record<ReportDesk, string> = { support: "Support", field: "Field", dev: "Dev" };
export const PRIORITY_LABEL: Record<string, string> = { immediate: "Immediate", urgent: "Urgent", high: "High", medium: "Medium", low: "Low" };
export const NO_CLIENT = "No client";
export const NO_CATEGORY = "No category";

const MIN = 60_000;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Half took less, half took more: one very long ticket doesn't skew it. */
export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = values.toSorted((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return Math.round(s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2);
}

export const nextMonth = (month: string, by = 1) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
/** Midnight on the first, South African time (no daylight saving there). */
export const monthStartMs = (month: string) => new Date(`${month}-01T00:00:00+02:00`).getTime();

const slaOf = (closed: ReportTicket[]) => {
  const counted = closed.filter((t) => t.met !== null);
  return counted.length ? Math.round((counted.filter((t) => t.met).length / counted.length) * 100) : null;
};
const closeMin = (closed: ReportTicket[]) => median(closed.map((t) => Math.max(0, (t.closedMs! - t.createdMs) / MIN - t.pausedMin)));

export function reportFigures(input: { tickets: ReportTicket[]; trips: ReportTrip[]; tripsBefore: ReportTrip[]; ratings: ReportRating[]; month: string }): ReportFigures {
  const { tickets, month } = input;
  const within = (m: string) => {
    const from = monthStartMs(m);
    const to = monthStartMs(nextMonth(m));
    return (ms: number | null) => ms !== null && ms >= from && ms < to;
  };
  const loggedIn = (m: string) => tickets.filter((t) => within(m)(t.createdMs));
  const closedIn = (m: string) => tickets.filter((t) => within(m)(t.closedMs));
  const km = (trips: ReportTrip[]) => round1(trips.reduce((s, t) => s + t.km, 0));

  const totals = (m: string, trips: ReportTrip[]): Totals => {
    const logged = loggedIn(m);
    const closed = closedIn(m);
    const rated = input.ratings.filter((r) => within(m)(r.atMs));
    return {
      logged: logged.length,
      closed: closed.length,
      sla: slaOf(closed),
      startMin: median(logged.filter((t) => t.startedMs !== null).map((t) => Math.max(0, (t.startedMs! - t.createdMs) / MIN))),
      closeMin: closeMin(closed),
      km: km(trips),
      rating: rated.length ? round1(rated.reduce((s, r) => s + r.rating, 0) / rated.length) : null,
      ratings: rated.length,
    };
  };

  const logged = loggedIn(month);
  const closed = closedIn(month);
  /** A ticket can belong to several keys (everyone on its team). */
  const group = (keys: (t: ReportTicket) => string[]): Map<string, Group> => {
    const out = new Map<string, Group>();
    const all = new Set([...logged, ...closed].flatMap(keys));
    for (const key of all) {
      const c = closed.filter((t) => keys(t).includes(key));
      out.set(key, { key, logged: logged.filter((t) => keys(t).includes(key)).length, closed: c.length, sla: slaOf(c), closeMin: closeMin(c) });
    }
    return out;
  };
  const empty = (key: string): Group => ({ key, logged: 0, closed: 0, sla: null, closeMin: null });
  const busiest = (a: Group, b: Group) => b.logged - a.logged || b.closed - a.closed || a.key.localeCompare(b.key);

  // A trip's client: the one typed on it, or its ticket's.
  const clientOf = new Map(tickets.map((t) => [`SNG-${t.number}`, t.client]));
  const kmBy = (key: (t: ReportTrip) => string) => {
    const out = new Map<string, number>();
    for (const t of input.trips) out.set(key(t), round1((out.get(key(t)) ?? 0) + t.km));
    return out;
  };
  const withKm = (groups: Map<string, Group>, kms: Map<string, number>) =>
    [...new Set([...groups.keys(), ...kms.keys()])].map((key) => ({ ...(groups.get(key) ?? empty(key)), km: kms.get(key) ?? 0 })).toSorted((a, b) => busiest(a, b) || b.km - a.km);

  const desks = group((t) => [t.desk]);
  const priorities = group((t) => [t.priority]);
  return {
    now: totals(month, input.trips),
    before: totals(nextMonth(month, -1), input.tripsBefore),
    months: Array.from({ length: 6 }, (_, i) => nextMonth(month, i - 5)).map((m) => ({ month: m, logged: loggedIn(m).length, closed: closedIn(m).length, sla: slaOf(closedIn(m)) })),
    desks: (Object.keys(DESK_LABEL) as ReportDesk[]).map((d) => desks.get(d) ?? empty(d)),
    priorities: Object.keys(PRIORITY_LABEL).map((p) => priorities.get(p) ?? empty(p)),
    categories: [...group((t) => [t.category ?? NO_CATEGORY]).values()].toSorted(busiest),
    clients: withKm(group((t) => [t.client ?? NO_CLIENT]), kmBy((t) => t.client ?? (t.ticket ? clientOf.get(t.ticket) : null) ?? NO_CLIENT)),
    people: withKm(group((t) => t.team), kmBy((t) => t.personId)).toSorted((a, b) => b.closed - a.closed || busiest(a, b)),
    missed: closed
      .filter((t) => t.met === false)
      .map((t) => ({ code: `SNG-${t.number}`, title: t.title, client: t.client, overMin: Math.max(0, Math.round((t.closedMs! - t.dueMs) / MIN)) }))
      .toSorted((a, b) => b.overMin - a.overMin),
  };
}
