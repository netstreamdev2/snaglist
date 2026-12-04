import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import ExcelJS from "exceljs";
import { PDFDocument, rgb, StandardFonts, type PDFPage } from "pdf-lib";
import { formatDuration } from "@/lib/datetime";
import { intervalMinutes } from "@/lib/live-data";
import { DESK_LABEL, monthStartMs, nextMonth, PRIORITY_LABEL, reportFigures, type Group, type ReportDesk, type ReportFigures, type ReportTicket, type ReportTrip } from "@/lib/report-stats";
import { fit, loadMileage, monthLabel, safe } from "./mileage";

/* ─────────────────────────────────────────────────────────────
   The monthly report, read as the signed-in person. Admins get the
   whole workspace; everyone else gets the tickets they're on and
   their own kilometres.
   ───────────────────────────────────────────────────────────── */

export type Report = ReportFigures & { org: { id: string; name: string }; month: string; monthLabel: string; mine: boolean; names: Record<string, string>; tickets: ReportTicket[] };

const PAGE = 1000;

/** Supabase hands back at most 1000 rows at a time: keep asking until there are no more. */
async function every<T>(read: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 50 * PAGE; from += PAGE) {
    const { data, error } = await read(from, from + PAGE - 1);
    if (error) throw new Error("Couldn't read the report.");
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

type Row = { id: string; number: number; title: string; desk: ReportDesk; priority: string; category: string | null; client: string | null; status: string; created_at: string; closed_at: string | null; sla_due_at: string; sla_met: boolean | null; sla_paused_total: string | null; ticket_assignees: { user_id: string }[] | null };

export async function loadReport(supabase: SupabaseClient, orgId: string, month: string, who: { id: string; admin: boolean }): Promise<Report | null> {
  const iso = (m: string) => new Date(monthStartMs(m)).toISOString();
  const first = iso(nextMonth(month, -5));
  const before = iso(nextMonth(month, -1));
  const end = iso(nextMonth(month));
  const only = who.admin ? null : who.id;

  const [rows, moves, ratings, m, mBefore, members] = await Promise.all([
    every<Row>((a, b) =>
      supabase
        .from("tickets")
        .select("id, number, title, desk, priority, category, client, status, created_at, closed_at, sla_due_at, sla_met, sla_paused_total, ticket_assignees(user_id)")
        .eq("org_id", orgId)
        .lt("created_at", end)
        .or(`created_at.gte.${first},closed_at.gte.${first}`)
        .order("number")
        .range(a, b),
    ),
    // The first move on from New, for tickets logged this month or last.
    every<{ ticket_id: string; at: string }>((a, b) =>
      supabase.from("ticket_events").select("ticket_id, at, tickets!inner(created_at)").eq("org_id", orgId).eq("kind", "status").gte("tickets.created_at", before).lt("tickets.created_at", end).order("at").order("id").range(a, b),
    ),
    every<{ ticket_id: string; rating: number; signed_at: string }>((a, b) => supabase.from("ticket_signoffs").select("ticket_id, rating, signed_at").eq("org_id", orgId).not("rating", "is", null).gte("signed_at", before).lt("signed_at", end).order("signed_at").order("id").range(a, b)),
    loadMileage(supabase, orgId, month, only),
    loadMileage(supabase, orgId, nextMonth(month, -1), only),
    supabase.from("memberships").select("user_id").eq("org_id", orgId),
  ]);
  if (!m) return null;

  const started = new Map<string, number>();
  for (const e of moves) if (!started.has(e.ticket_id)) started.set(e.ticket_id, new Date(e.at).getTime());
  const tickets = rows
    .map((r): ReportTicket => ({
      id: r.id,
      number: r.number,
      title: r.title,
      desk: r.desk,
      priority: r.priority,
      category: r.category,
      client: r.client,
      status: r.status,
      createdMs: new Date(r.created_at).getTime(),
      closedMs: r.closed_at ? new Date(r.closed_at).getTime() : null,
      dueMs: new Date(r.sla_due_at).getTime(),
      met: r.closed_at ? r.sla_met : null,
      pausedMin: intervalMinutes(r.sla_paused_total),
      team: (r.ticket_assignees ?? []).map((a) => a.user_id),
      startedMs: started.get(r.id) ?? null,
    }))
    .filter((t) => who.admin || t.team.includes(who.id));
  const seen = new Set(tickets.map((t) => t.id));
  const trips = (x: typeof m | null): ReportTrip[] => (x?.trips ?? []).map((t) => ({ personId: t.personId, client: t.client, ticket: t.ticket, km: t.km }));

  // Names for everyone who shows up, including people who have left.
  const ids = [...new Set([...(members.data ?? []).map((x) => x.user_id as string), ...tickets.flatMap((t) => t.team), ...m.trips.map((t) => t.personId)])];
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const names = Object.fromEntries(ids.map((id) => [id, (profiles ?? []).find((p) => p.id === id)?.full_name?.trim() || "Former member"]));

  return {
    ...reportFigures({
      tickets,
      month,
      trips: trips(m),
      tripsBefore: trips(mBefore),
      ratings: ratings.filter((r) => who.admin || seen.has(r.ticket_id)).map((r) => ({ ticketId: r.ticket_id, rating: r.rating, atMs: new Date(r.signed_at).getTime() })),
    }),
    org: m.org,
    month,
    monthLabel: monthLabel(month),
    mine: !who.admin,
    names,
    tickets,
  };
}

export function reportName(r: Report, ext: "xlsx" | "pdf") {
  const slug = r.org.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `report-${slug}${r.mine ? "-mine" : ""}-${r.month}.${ext}`;
}

const pct = (n: number | null) => (n === null ? "-" : `${n}%`);
const took = (n: number | null) => (n === null ? "-" : formatDuration(n));
const headline = (r: Report): [string, string, string][] => [
  ["Tickets logged", String(r.now.logged), String(r.before.logged)],
  ["Tickets closed", String(r.now.closed), String(r.before.closed)],
  ["SLAs met", pct(r.now.sla), pct(r.before.sla)],
  ["Time to start (typical)", took(r.now.startMin), took(r.before.startMin)],
  ["Time to close (typical)", took(r.now.closeMin), took(r.before.closeMin)],
  ["Client rating (out of 5)", r.now.rating === null ? "-" : r.now.rating.toFixed(1), r.before.rating === null ? "-" : r.before.rating.toFixed(1)],
  ["Kilometres", r.now.km.toFixed(1), r.before.km.toFixed(1)],
];

/* ── Excel ────────────────────────────────────────────────── */

export async function reportXlsx(r: Report): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Snaglist";
  wb.created = new Date();
  type Col = { header: string; key: string; width: number; style?: Partial<ExcelJS.Style> };
  const sheet = (name: string, columns: Col[], rows: Record<string, unknown>[]) => {
    const ws = wb.addWorksheet(name);
    ws.columns = columns;
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1A4F43" } };
    head.height = 20;
    head.alignment = { vertical: "middle" };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    for (const row of rows) ws.addRow(row);
  };
  const hours = (min: number | null) => (min === null ? null : Math.round((min / 60) * 10) / 10);
  const share = (n: number | null) => (n === null ? null : n / 100);
  const cols = (what: string, km: boolean): Col[] => [
    { header: what, key: "name", width: 30 },
    { header: "Logged", key: "logged", width: 10 },
    { header: "Closed", key: "closed", width: 10 },
    { header: "SLAs met", key: "sla", width: 11, style: { numFmt: "0%" } },
    { header: "Hours to close", key: "hours", width: 15, style: { numFmt: "#,##0.0" } },
    ...(km ? [{ header: "Kilometres", key: "km", width: 12, style: { numFmt: "#,##0.0" } }] : []),
  ];
  const rows = (groups: (Group & { km?: number })[], name: (key: string) => string = (k) => k) => groups.map((g) => ({ name: name(g.key), logged: g.logged, closed: g.closed, sla: share(g.sla), hours: hours(g.closeMin), km: g.km }));

  sheet("Summary", [{ header: r.mine ? `Your ${r.monthLabel}` : `${r.org.name}, ${r.monthLabel}`, key: "a", width: 36 }, { header: "This month", key: "b", width: 14 }, { header: "Month before", key: "c", width: 14 }], headline(r).map(([a, b, c]) => ({ a, b, c })));
  sheet("Six months", [{ header: "Month", key: "month", width: 18 }, { header: "Logged", key: "logged", width: 10 }, { header: "Closed", key: "closed", width: 10 }, { header: "SLAs met", key: "sla", width: 11, style: { numFmt: "0%" } }], r.months.map((m) => ({ ...m, month: monthLabel(m.month), sla: share(m.sla) })));
  sheet("Clients", cols("Client", true), rows(r.clients));
  if (!r.mine) sheet("People", cols("Person", true), rows(r.people, (id) => r.names[id] ?? "Former member"));
  sheet("Desks", cols("Desk", false), rows(r.desks, (d) => DESK_LABEL[d as ReportDesk]));
  sheet("Priorities", cols("Priority", false), rows(r.priorities, (p) => PRIORITY_LABEL[p] ?? p));
  sheet("Categories", cols("Category", false), rows(r.categories));
  const from = monthStartMs(r.month);
  const to = monthStartMs(nextMonth(r.month));
  const inMonth = (ms: number | null) => ms !== null && ms >= from && ms < to;
  // Excel has no time zones: shift so the cell shows South African time.
  const local = (ms: number | null) => (ms === null ? null : new Date(ms + 2 * 3_600_000));
  const when = { numFmt: "yyyy-mm-dd hh:mm" };
  sheet(
    "Tickets",
    [
      { header: "Ticket", key: "code", width: 11 },
      { header: "Title", key: "title", width: 44 },
      { header: "Client", key: "client", width: 24 },
      { header: "Desk", key: "desk", width: 10 },
      { header: "Priority", key: "priority", width: 11 },
      { header: "Category", key: "category", width: 20 },
      { header: "Team", key: "team", width: 28 },
      { header: "Logged", key: "logged", width: 17, style: when },
      { header: "Closed", key: "closed", width: 17, style: when },
      { header: "SLA", key: "sla", width: 9 },
    ],
    r.tickets
      .filter((t) => inMonth(t.createdMs) || inMonth(t.closedMs))
      .map((t) => ({ code: `SNG-${t.number}`, title: t.title, client: t.client, desk: DESK_LABEL[t.desk], priority: PRIORITY_LABEL[t.priority] ?? t.priority, category: t.category, team: t.team.map((id) => r.names[id]).join(", "), logged: local(t.createdMs), closed: local(t.closedMs), sla: t.met === null ? "" : t.met ? "Met" : "Missed" })),
  );
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

/* ── PDF ──────────────────────────────────────────────────── */

export async function reportPdf(r: Report): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Report, ${r.monthLabel}`);
  doc.setProducer("Snaglist");
  doc.setCreator("Snaglist");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const forest = rgb(0x1a / 255, 0x4f / 255, 0x43 / 255);
  const sand = rgb(0xf3 / 255, 0xed / 255, 0xe2 / 255);
  const ink = rgb(0.09, 0.12, 0.11);
  const ink3 = rgb(0.42, 0.45, 0.44);
  const white = rgb(1, 1, 1);
  const W = 595;
  const H = 842; // A4 portrait
  const M = 36;
  let page: PDFPage = doc.addPage([W, H]);
  let pageNo = 1;
  let y = H - 124;
  const footer = () => page.drawText(fit(regular, `${r.org.name} · ${r.mine ? "Own report" : "Report"} ${r.monthLabel} · page ${pageNo}`, 8, W - 2 * M), { x: M, y: 20, size: 8, font: regular, color: ink3 });
  const room = (need: number) => {
    if (y - need > 44) return false;
    footer();
    page = doc.addPage([W, H]);
    pageNo += 1;
    y = H - M - 10;
    return true;
  };

  page.drawRectangle({ x: 0, y: H - 92, width: W, height: 92, color: forest });
  page.drawText("snaglist", { x: M, y: H - 44, size: 20, font: bold, color: white });
  page.drawText(safe(`${r.mine ? "Your month" : "Monthly report"} · ${r.monthLabel}`), { x: M, y: H - 72, size: 13, font: regular, color: sand });
  const org = fit(bold, r.org.name, 12, 260);
  page.drawText(org, { x: W - M - bold.widthOfTextAtSize(org, 12), y: H - 44, size: 12, font: bold, color: white });

  type Col = { label: string; w: number; right?: boolean };
  const table = (title: string, cols: Col[], rows: string[][], none: string) => {
    const head = () => {
      page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 18, color: forest });
      let x = M + 6;
      for (const c of cols) {
        page.drawText(c.label, { x: c.right ? x + c.w - 10 - bold.widthOfTextAtSize(c.label, 7.5) : x, y, size: 7.5, font: bold, color: white });
        x += c.w;
      }
      y -= 20;
    };
    room(70);
    page.drawText(safe(title), { x: M, y, size: 12, font: bold, color: ink });
    y -= 22;
    if (!rows.length) {
      page.drawText(none, { x: M, y, size: 10, font: regular, color: ink3 });
      y -= 30;
      return;
    }
    head();
    rows.forEach((row, i) => {
      if (room(16)) head();
      if (i % 2) page.drawRectangle({ x: M, y: y - 5, width: W - 2 * M, height: 16, color: sand });
      let x = M + 6;
      row.forEach((cell, j) => {
        const c = cols[j]!;
        const text = fit(regular, cell, 9, c.w - 10);
        page.drawText(text, { x: c.right ? x + c.w - 10 - regular.widthOfTextAtSize(text, 9) : x, y, size: 9, font: regular, color: j ? ink3 : ink });
        x += c.w;
      });
      y -= 16;
    });
    y -= 20;
  };

  const inner = W - 2 * M - 6;
  const cols = (what: string, km: boolean): Col[] => {
    const rest = km ? 5 : 4;
    return [{ label: what, w: inner - rest * 66 }, ...["LOGGED", "CLOSED", "SLAS MET", "TO CLOSE", ...(km ? ["KM"] : [])].map((label) => ({ label, w: 66, right: true }))];
  };
  const rows = (groups: (Group & { km?: number })[], name: (key: string) => string = (k) => k) => groups.map((g) => [name(g.key), String(g.logged), String(g.closed), pct(g.sla), took(g.closeMin), ...(g.km === undefined ? [] : [g.km.toFixed(1)])]);

  table("The month", [{ label: "", w: inner - 220 }, { label: "THIS MONTH", w: 110, right: true }, { label: "MONTH BEFORE", w: 110, right: true }], headline(r), "");
  table("Clients", cols("CLIENT", true), rows(r.clients), "No tickets or trips this month.");
  if (!r.mine) table("People", cols("PERSON", true), rows(r.people, (id) => r.names[id] ?? "Former member"), "Nobody had a ticket or a trip this month.");
  table("Desks", cols("DESK", false), rows(r.desks, (d) => DESK_LABEL[d as ReportDesk]), "");
  table("Priorities", cols("PRIORITY", false), rows(r.priorities, (p) => PRIORITY_LABEL[p] ?? p), "");
  table("Categories", cols("CATEGORY", false), rows(r.categories), "No tickets this month.");
  table("Missed SLAs", [{ label: "TICKET", w: 66 }, { label: "TITLE", w: inner - 66 - 130 - 70 }, { label: "CLIENT", w: 130 }, { label: "LATE BY", w: 70, right: true }], r.missed.map((t) => [t.code, t.title, t.client ?? "-", formatDuration(t.overMin)]), r.now.sla === null ? "No tickets closed this month." : "None. Every closed ticket met its SLA.");
  footer();
  return doc.save();
}
