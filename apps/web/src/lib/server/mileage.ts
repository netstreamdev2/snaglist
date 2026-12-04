import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import ExcelJS from "exceljs";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

/* ─────────────────────────────────────────────────────────────
   Monthly mileage: every finished trip in a month, read as the
   signed-in person, so row-level security decides whose trips come
   back (a driver gets their own; a workspace admin gets everyone's;
   support only with live access). Months run in Johannesburg time.
   ───────────────────────────────────────────────────────────── */

import { METHOD_LABEL, type Mileage, type MileagePerson, type MileageTrip, type TripMethod } from "@/lib/trip-types";

export { METHOD_LABEL, type Mileage, type MileagePerson, type MileageTrip, type TripMethod };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TZ = "Africa/Johannesburg";

export const isMonth = (m: string | null | undefined): m is string => Boolean(m && MONTH.test(m));
export const isUuid = (v: string | null | undefined): v is string => Boolean(v && UUID.test(v));

export function thisMonth(now = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).formatToParts(now);
  return `${p.find((x) => x.type === "year")!.value}-${p.find((x) => x.type === "month")!.value}`;
}

export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const monthLabel = (month: string) => new Intl.DateTimeFormat("en-ZA", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${month}-01T00:00:00Z`));

const day = new Intl.DateTimeFormat("en-ZA", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const clock = new Intl.DateTimeFormat("en-ZA", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });

type Row = {
  id: string;
  user_id: string;
  method: TripMethod;
  purpose: string;
  client: string | null;
  note: string | null;
  start_km: number | null;
  end_km: number | null;
  distance_km: number | null;
  start_place: string | null;
  end_place: string | null;
  started_at: string;
  ended_at: string | null;
  tickets: { number: number } | null;
};

/** Null when the workspace can't be read by this person at all. */
export async function loadMileage(supabase: SupabaseClient, orgId: string, month: string, personId?: string | null): Promise<Mileage | null> {
  const { data: org } = await supabase.from("organizations").select("id, name").eq("id", orgId).maybeSingle();
  if (!org) return null;
  const { data: ws } = await supabase.from("workspace_settings").select("settings").eq("org_id", orgId).maybeSingle();
  const rawRate = (ws?.settings as { mileageRate?: number | null } | undefined)?.mileageRate;
  const rate = typeof rawRate === "number" && rawRate > 0 ? rawRate : null;

  // Johannesburg has no daylight saving: months start at 00:00 +02:00.
  const from = `${month}-01T00:00:00+02:00`;
  const to = `${shiftMonth(month, 1)}-01T00:00:00+02:00`;
  let q = supabase
    .from("trips")
    .select("id, user_id, method, purpose, client, note, start_km, end_km, distance_km, start_place, end_place, started_at, ended_at, tickets(number)")
    .eq("org_id", orgId)
    .not("ended_at", "is", null)
    .gte("started_at", from)
    .lt("started_at", to)
    .order("started_at", { ascending: true })
    .limit(5000);
  if (personId) q = q.eq("user_id", personId);
  const { data, error } = await q.returns<Row[]>();
  if (error) throw new Error("Couldn't read trips.");
  const rows = data ?? [];

  const trips = await toTrips(supabase, rows);

  const people = new Map<string, MileagePerson>();
  for (const t of trips) {
    const p = people.get(t.personId) ?? { id: t.personId, name: t.person, trips: 0, km: 0, byMethod: {} };
    p.trips += 1;
    p.km = round(p.km + t.km);
    p.byMethod[t.method] = round((p.byMethod[t.method] ?? 0) + t.km);
    people.set(t.personId, p);
  }

  return {
    org: { id: org.id as string, name: org.name as string },
    month,
    monthLabel: monthLabel(month),
    trips,
    people: [...people.values()].sort((a, b) => b.km - a.km),
    totalKm: round(trips.reduce((s, t) => s + t.km, 0)),
    rate,
  };
}

/** Trips on the road right now (started, not arrived): your own, or everyone's for an admin (RLS). */
export async function loadOpenTrips(supabase: SupabaseClient, orgId: string): Promise<MileageTrip[]> {
  const { data } = await supabase
    .from("trips")
    .select("id, user_id, method, purpose, client, note, start_km, end_km, distance_km, start_place, end_place, started_at, ended_at, tickets(number)")
    .eq("org_id", orgId)
    .is("ended_at", null)
    .order("started_at", { ascending: false })
    .limit(50)
    .returns<Row[]>();
  return toTrips(supabase, data ?? []);
}

async function toTrips(supabase: SupabaseClient, rows: Row[]): Promise<MileageTrip[]> {
  const ids = [...new Set(rows.map((r) => r.user_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: profiles } = await supabase.from("profiles").select("id, full_name").in("id", ids);
    for (const p of profiles ?? []) names.set(p.id as string, (p.full_name as string | null) || "Someone");
  }
  return rows.map((r) => ({
    id: r.id,
    personId: r.user_id,
    person: names.get(r.user_id) ?? "Someone",
    startedAt: r.started_at,
    date: `${day.format(new Date(r.started_at))} ${clock.format(new Date(r.started_at))}`,
    purpose: r.purpose,
    client: r.client,
    ticket: r.tickets ? `SNG-${r.tickets.number}` : null,
    method: r.method,
    from: r.start_place,
    to: r.end_place,
    startKm: r.start_km === null ? null : Number(r.start_km),
    endKm: r.end_km === null ? null : Number(r.end_km),
    km: Number(r.distance_km ?? 0),
    note: r.note,
  }));
}

const round = (n: number) => Math.round(n * 10) / 10;
const money = (n: number) => Math.round(n * 100) / 100;

export function exportName(m: Mileage, ext: "xlsx" | "pdf", personName?: string) {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `mileage-${slug(m.org.name)}${personName ? `-${slug(personName)}` : ""}-${m.month}.${ext}`;
}

/* ── Excel ────────────────────────────────────────────────── */

const FOREST = "FF1A4F43";
const SAND = "FFF3EDE2";

export async function mileageXlsx(m: Mileage): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Snaglist";
  wb.created = new Date();

  const head = (ws: ExcelJS.Worksheet) => {
    const row = ws.getRow(1);
    row.font = { bold: true, color: { argb: "FFFFFFFF" } };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: FOREST } };
    row.height = 20;
    row.alignment = { vertical: "middle" };
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };

  const sum = wb.addWorksheet("Summary");
  sum.columns = [
    { header: "Person", key: "name", width: 28 },
    { header: "Trips", key: "trips", width: 9 },
    { header: "Kilometres", key: "km", width: 13, style: { numFmt: "#,##0.0" } },
    ...(m.rate ? [{ header: `Claim (R${m.rate.toFixed(2)}/km)`, key: "claim", width: 18, style: { numFmt: '"R" #,##0.00' } }] : []),
    ...(Object.keys(METHOD_LABEL) as TripMethod[]).map((k) => ({ header: `${METHOD_LABEL[k]} km`, key: k, width: 17, style: { numFmt: "#,##0.0" } })),
  ];
  head(sum);
  for (const p of m.people) sum.addRow({ name: p.name, trips: p.trips, km: p.km, ...(m.rate ? { claim: money(p.km * m.rate) } : {}), ...p.byMethod });
  const total = sum.addRow({ name: `Total, ${m.monthLabel}`, trips: m.trips.length, km: m.totalKm, ...(m.rate ? { claim: money(m.totalKm * m.rate) } : {}) });
  total.font = { bold: true };
  total.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SAND } };

  const ws = wb.addWorksheet("Trips");
  ws.columns = [
    { header: "Date", key: "date", width: 18 },
    { header: "Person", key: "person", width: 22 },
    { header: "Purpose", key: "purpose", width: 16 },
    { header: "Client", key: "client", width: 22 },
    { header: "Ticket", key: "ticket", width: 11 },
    { header: "How", key: "method", width: 16 },
    { header: "From", key: "from", width: 30 },
    { header: "To", key: "to", width: 30 },
    { header: "Odometer start", key: "startKm", width: 15, style: { numFmt: "#,##0" } },
    { header: "Odometer end", key: "endKm", width: 14, style: { numFmt: "#,##0" } },
    { header: "Kilometres", key: "km", width: 12, style: { numFmt: "#,##0.0" } },
    ...(m.rate ? [{ header: "Claim (R)", key: "claim", width: 13, style: { numFmt: '"R" #,##0.00' } }] : []),
    { header: "Note", key: "note", width: 30 },
  ];
  head(ws);
  for (const t of m.trips) ws.addRow({ ...t, method: METHOD_LABEL[t.method], ...(m.rate ? { claim: money(t.km * m.rate) } : {}) });
  ws.autoFilter = { from: "A1", to: m.rate ? "M1" : "L1" };
  const end = ws.addRow({ date: "Total", km: m.totalKm, ...(m.rate ? { claim: money(m.totalKm * m.rate) } : {}) });
  end.font = { bold: true };
  end.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SAND } };

  return new Uint8Array(await wb.xlsx.writeBuffer());
}

/* ── PDF ──────────────────────────────────────────────────── */

// The standard PDF fonts only cover Windows-1252; anything else is swapped or dropped.
export const safe = (s: string) =>
  s
    .replace(/[→]/g, "->")
    .replace(/[  ]/g, " ")
    .replace(/[^\x20-\x7E -ÿ–—‘’“”•…€]/g, "");

export function fit(font: PDFFont, s: string, size: number, width: number) {
  let t = safe(s);
  if (font.widthOfTextAtSize(t, size) <= width) return t;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, size) > width) t = t.slice(0, -1);
  return `${t}…`;
}

export async function mileagePdf(m: Mileage): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Mileage, ${m.monthLabel}`);
  doc.setProducer("Snaglist");
  doc.setCreator("Snaglist");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);

  const forest = rgb(0x1a / 255, 0x4f / 255, 0x43 / 255);
  const sand = rgb(0xf3 / 255, 0xed / 255, 0xe2 / 255);
  const line = rgb(0xdd / 255, 0xd3 / 255, 0xc1 / 255);
  const ink = rgb(0.09, 0.12, 0.11);
  const ink3 = rgb(0.42, 0.45, 0.44);
  const W = 842;
  const H = 595; // A4 landscape
  const M = 36;

  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  let pageNo = 1;

  const footer = () => {
    page.drawText(safe(`${m.org.name} · Mileage ${m.monthLabel} · page ${pageNo}`), { x: M, y: 20, size: 8, font: regular, color: ink3 });
    page.drawText("Kilometres come from odometer readings, map routes or entries by the driver.", { x: W - M - regular.widthOfTextAtSize("Kilometres come from odometer readings, map routes or entries by the driver.", 8), y: 20, size: 8, font: regular, color: ink3 });
  };

  // Header band.
  page.drawRectangle({ x: 0, y: H - 92, width: W, height: 92, color: forest });
  page.drawText("snaglist", { x: M, y: H - 44, size: 20, font: bold, color: rgb(1, 1, 1) });
  page.drawText(safe(`Mileage · ${m.monthLabel}`), { x: M, y: H - 72, size: 13, font: regular, color: sand });
  const orgW = bold.widthOfTextAtSize(safe(m.org.name), 12);
  page.drawText(safe(m.org.name), { x: W - M - orgW, y: H - 44, size: 12, font: bold, color: rgb(1, 1, 1) });
  const tot = `${m.totalKm.toFixed(1)} km${m.rate ? `  ·  R ${money(m.totalKm * m.rate).toFixed(2)}` : ""}`;
  const totW = mono.widthOfTextAtSize(safe(tot), 20);
  page.drawText(safe(tot), { x: W - M - totW, y: H - 74, size: 20, font: mono, color: rgb(1, 1, 1) });
  if (m.rate) {
    const r = `Claimed at R${m.rate.toFixed(2)} per km`;
    page.drawText(r, { x: W - M - regular.widthOfTextAtSize(r, 9), y: H - 88, size: 9, font: regular, color: sand });
  }
  y = H - 120;

  // Summary per person.
  page.drawText("PER PERSON", { x: M, y, size: 8, font: bold, color: ink3 });
  y -= 16;
  for (const p of m.people) {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 20, borderColor: line, borderWidth: 0.6 });
    page.drawText(fit(regular, p.name, 10, 260), { x: M + 8, y, size: 10, font: bold, color: ink });
    page.drawText(`${p.trips} trip${p.trips === 1 ? "" : "s"}`, { x: M + 290, y, size: 10, font: regular, color: ink3 });
    const how = (Object.keys(p.byMethod) as TripMethod[]).map((k) => `${METHOD_LABEL[k]} ${p.byMethod[k]!.toFixed(1)}`).join("   ");
    page.drawText(fit(regular, how, 9, 300), { x: M + 370, y, size: 9, font: regular, color: ink3 });
    const k = `${p.km.toFixed(1)} km${m.rate ? `  R ${money(p.km * m.rate).toFixed(2)}` : ""}`;
    page.drawText(k, { x: W - M - 8 - mono.widthOfTextAtSize(k, 11), y, size: 11, font: mono, color: forest });
    y -= 22;
    if (y < 80) {
      footer();
      page = doc.addPage([W, H]);
      pageNo += 1;
      y = H - M;
    }
  }
  if (m.people.length === 0) {
    page.drawText("No finished trips this month.", { x: M, y, size: 11, font: regular, color: ink3 });
    y -= 20;
  }
  y -= 14;

  // Every trip.
  const cols = [
    { label: "DATE", w: 92 },
    { label: "PERSON", w: 100 },
    { label: "PURPOSE", w: 78 },
    { label: "CLIENT / TICKET", w: 120 },
    { label: "HOW", w: 74 },
    { label: "FROM -> TO", w: 196 },
    { label: "ODOMETER", w: 70 },
    { label: "KM", w: 40 },
  ];
  const tableHead = () => {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 18, color: forest });
    let x = M + 6;
    for (const c of cols) {
      page.drawText(c.label, { x: c.label === "KM" ? W - M - 6 - bold.widthOfTextAtSize("KM", 7.5) : x, y: y, size: 7.5, font: bold, color: rgb(1, 1, 1) });
      x += c.w;
    }
    y -= 20;
  };
  if (m.trips.length) {
    page.drawText("EVERY TRIP", { x: M, y, size: 8, font: bold, color: ink3 });
    y -= 16;
    tableHead();
  }
  m.trips.forEach((t, i) => {
    if (y < 60) {
      footer();
      page = doc.addPage([W, H]);
      pageNo += 1;
      y = H - M;
      tableHead();
    }
    if (i % 2 === 1) page.drawRectangle({ x: M, y: y - 5, width: W - 2 * M, height: 16, color: sand });
    const cells = [
      t.date,
      t.person,
      t.purpose,
      [t.client, t.ticket].filter(Boolean).join(" · ") || "-",
      METHOD_LABEL[t.method],
      t.from || t.to ? `${t.from ?? "?"} -> ${t.to ?? "?"}` : "-",
      t.startKm !== null && t.endKm !== null ? `${t.startKm}-${t.endKm}` : "-",
    ];
    let x = M + 6;
    cells.forEach((c, j) => {
      page.drawText(fit(j === 6 ? mono : regular, c, 8, cols[j]!.w - 6), { x, y, size: 8, font: j === 6 ? mono : regular, color: j === 1 ? ink : ink3 });
      x += cols[j]!.w;
    });
    const k = t.km.toFixed(1);
    page.drawText(k, { x: W - M - 6 - mono.widthOfTextAtSize(k, 9), y, size: 9, font: mono, color: ink });
    y -= 16;
  });
  footer();
  return doc.save();
}
