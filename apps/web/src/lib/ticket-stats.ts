import { localTime } from "@/lib/local-time";
import { isClosed, type Desk, type Ticket } from "@/lib/mock-data";

/** Figures for the Overview and Management, counted from the workspace's real tickets. Days are South African days. */
export const DESKS: Desk[] = ["support", "field", "dev"];
const DAY = 86_400_000;
const dayKey = (ms: number) => localTime(ms).slice(0, 10);
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type Day = { key: string; day: string; date: string; weekend: boolean; opened: Record<Desk, number>; closed: number };

/** The last `n` days, oldest first: opened per desk, and closed. */
export function byDay(tickets: Ticket[], nowMs: number, n = 14): Day[] {
  const days = Array.from({ length: n }, (_, i): Day => {
    const key = dayKey(nowMs - (n - 1 - i) * DAY);
    const [y, m, d] = key.split("-").map(Number) as [number, number, number];
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return { key, day: DOW[dow]!, date: `${d} ${MON[m - 1]}`, weekend: dow === 0 || dow === 6, opened: { support: 0, field: 0, dev: 0 }, closed: 0 };
  });
  const at = new Map(days.map((d) => [d.key, d]));
  for (const t of tickets) {
    if (t.createdAtMs !== undefined) {
      const d = at.get(dayKey(t.createdAtMs));
      if (d) d.opened[t.desk]++;
    }
    if (t.closedAtMs !== undefined) {
      const d = at.get(dayKey(t.closedAtMs));
      if (d) d.closed++;
    }
  }
  return days;
}

export const openTickets = (tickets: Ticket[]) => tickets.filter((t) => !isClosed(t.status));
export const closedSince = (tickets: Ticket[], ms: number) => tickets.filter((t) => t.closedAtMs !== undefined && t.closedAtMs >= ms);

/** Open, its clock running, and breached or in the last quarter of its SLA. Soonest first. */
export function atRisk(tickets: Ticket[]) {
  return openTickets(tickets)
    .filter((t) => t.pausedAtMs === undefined && t.slaMinutesLeft !== undefined && t.slaTotal && t.slaMinutesLeft <= t.slaTotal / 4)
    .toSorted((a, b) => a.slaMinutesLeft! - b.slaMinutesLeft!);
}

/** Share of closed tickets that met their SLA, or null when none have closed. */
export function slaRate(closed: Ticket[]) {
  const counted = closed.filter((t) => t.slaResult);
  return counted.length ? Math.round((counted.filter((t) => t.slaResult!.met).length / counted.length) * 100) : null;
}

/** Midnight on the first of this month, South African time. */
export const monthStart = (nowMs: number) => new Date(`${localTime(nowMs).slice(0, 7)}-01T00:00:00+02:00`).getTime();

/** "Friday, 4 December" */
export function longDay(nowMs: number) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Johannesburg" }).format(nowMs).replace(/^(\w+) /, "$1, ");
}
