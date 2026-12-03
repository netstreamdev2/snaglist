/**
 * Demo data for the first UI pass. Everything here is fictional.
 * It mirrors the shape the Supabase tables will have, so swapping
 * in real queries later is a data-layer change, not a UI rewrite.
 */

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
};

export const tenant = {
  name: "Netstream Integrated Solutions",
  plan: "Business",
  subdomain: "netstream",
};

export const me: Person = {
  id: "u-lerato",
  name: "Lerato Mokoena",
  initials: "LM",
  role: "Service desk lead",
  tint: "forest",
};

export const people: Record<string, Person> = {
  "u-lerato": me,
  "u-sipho": { id: "u-sipho", name: "Sipho Ndlovu", initials: "SN", role: "Field technician", tint: "sand" },
  "u-anika": { id: "u-anika", name: "Anika Venter", initials: "AV", role: "Developer", tint: "moss" },
  "u-tom": { id: "u-tom", name: "Tom Barker", initials: "TB", role: "Field technician", tint: "clay" },
  "u-thandi": { id: "u-thandi", name: "Thandi Nkosi", initials: "TN", role: "Support engineer", tint: "forest" },
  "u-jonah": { id: "u-jonah", name: "Jonah Keller", initials: "JK", role: "Field technician", tint: "moss" },
  "u-mpho": { id: "u-mpho", name: "Mpho Dube", initials: "MD", role: "Field technician", tint: "sand" },
  "u-ruth": { id: "u-ruth", name: "Ruth Okafor", initials: "RO", role: "Field technician", tint: "clay" },
  "u-naledi": { id: "u-naledi", name: "Naledi Khumalo", initials: "NK", role: "Operations admin", tint: "forest" },
  "u-chris": { id: "u-chris", name: "Chris Botha", initials: "CB", role: "Developer", tint: "moss" },
  "u-john": { id: "u-john", name: "John Mahlangu", initials: "JM", role: "Field technician", tint: "sand" },
  "u-kabelo": { id: "u-kabelo", name: "Kabelo Mthembu", initials: "KM", role: "Developer", tint: "clay" },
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

export const tickets: Ticket[] = [
  /* ── Open ─────────────────────────────────────────────────── */
  {
    id: "t-1042",
    code: "SNG-1042",
    desk: "support",
    priority: 1,
    title: "Phones down across reception",
    client: "Brightside Dental",
    site: "Main St practice",
    asset: "Line 3 · PBX",
    status: "in_progress",
    assignee: "u-thandi",
    slaMinutesLeft: 72,
    slaTotal: 240,
    openedAgo: "48m",
    needsYou: true,
    openedAt: "2026-11-25T13:12",
    loggedBy: "u-naledi",
    contact: "Sam Daniels, practice manager",
    description: "All reception handsets show 'No service'. Patients can't get through; the practice is using a cellphone for now. The PBX rebooted overnight after a power dip.",
  },
  {
    id: "t-1036",
    code: "SNG-1036",
    desk: "field",
    priority: 1,
    title: "No dial tone on lines 4–6",
    client: "Marula Hotel",
    site: "Front desk",
    asset: "Lines 4–6",
    status: "en_route",
    assignee: "u-jonah",
    slaMinutesLeft: 41,
    slaTotal: 180,
    km: 18.0,
    openedAgo: "2h",
    needsYou: true,
    openedAt: "2026-11-25T12:00",
    loggedBy: "u-naledi",
    contact: "Thuli Dlamini, front office",
    description: "Lines 4, 5 and 6 went dead after building work in the lobby. Remote tests show a break between the patch panel and the front desk.",
  },
  {
    id: "t-1039",
    code: "SNG-1039",
    desk: "dev",
    priority: 2,
    title: "Invoice export times out over 5,000 rows",
    client: "Oakridge Logistics",
    status: "in_review",
    assignee: "u-anika",
    pr: "#482",
    openedAgo: "1d",
    needsYou: true,
    openedAt: "2026-11-24T10:20",
    loggedBy: "u-lerato",
    contact: "Mark Steyn, finance",
    description: "Month-end export fails with a timeout once an invoice run passes about 5,000 lines. The fix streams the export in pages instead of building it in memory.",
  },
  {
    id: "t-1040",
    code: "SNG-1040",
    desk: "support",
    priority: 2,
    title: "Fibre link down at the Rosebank campus",
    client: "Summit College",
    site: "Rosebank campus",
    asset: "FTTB · 200 Mbps",
    status: "third_party",
    assignee: "u-thandi",
    slaMinutesLeft: 150,
    slaTotal: 480,
    openedAgo: "4h",
    openedAt: "2026-11-25T09:40",
    loggedBy: "u-naledi",
    contact: "Lindiwe Zulu, IT coordinator",
    description: "The campus router is fine but the fibre line has no light. Logged a fault with the line provider; waiting for their technician.",
    thirdParty: { name: "Openserve", ref: "OS-88412", since: "2026-11-25T10:05" },
  },
  {
    id: "t-1044",
    code: "SNG-1044",
    desk: "dev",
    priority: 2,
    title: "Stock sync fails with 502 from the supplier API",
    client: "Oakridge Logistics",
    status: "third_party",
    assignee: "u-chris",
    openedAgo: "1d",
    openedAt: "2026-11-24T15:50",
    loggedBy: "u-lerato",
    contact: "Ravi Pillay, warehouse",
    description: "Nightly stock sync stops halfway with 502 errors from the supplier's API. Our side retries correctly; the supplier has confirmed an outage on their end.",
    thirdParty: { name: "StockLink", ref: "SL-2291", since: "2026-11-24T16:40" },
  },
  {
    id: "t-1041",
    code: "SNG-1041",
    desk: "field",
    priority: 2,
    title: "Replace faulty PoE switch in server room",
    client: "Oakridge Logistics",
    site: "Warehouse B",
    asset: "SW-02 · 24-port",
    status: "new",
    assignee: "u-tom",
    slaMinutesLeft: 310,
    slaTotal: 480,
    km: 24.6,
    openedAgo: "3h",
    openedAt: "2026-11-25T11:00",
    loggedBy: "u-naledi",
    contact: "Ravi Pillay, warehouse",
    description: "Ports 12–24 keep dropping power, taking the scanners offline. A replacement switch is in stock at the office.",
  },
  {
    id: "t-1033",
    code: "SNG-1033",
    desk: "support",
    priority: 2,
    title: "VPN drops every 20 minutes",
    client: "Larch Medical Centre",
    site: "Consulting rooms",
    status: "in_progress",
    assignee: "u-thandi",
    slaMinutesLeft: 220,
    slaTotal: 480,
    openedAgo: "5h",
    openedAt: "2026-11-25T09:00",
    loggedBy: "u-naledi",
    contact: "Dr. Anke Vos",
    description: "Doctors working from the consulting rooms lose the VPN roughly every 20 minutes. Looks like a session timeout on the firewall after last week's update.",
  },
  {
    id: "t-1045",
    code: "SNG-1045",
    desk: "field",
    priority: 3,
    title: "Mount screen and run cabling in the boardroom",
    client: "Fenwick & Co",
    site: "Head office",
    asset: "Boardroom",
    status: "new",
    assignee: "u-john",
    slaMinutesLeft: 2400,
    slaTotal: 2880,
    km: 9.2,
    openedAgo: "30m",
    openedAt: "2026-11-25T13:30",
    loggedBy: "u-naledi",
    contact: "Jo Fenwick, office manager",
    description: "Wall-mount the new 75-inch screen and run HDMI and network to the table box before Friday's board meeting.",
  },
  {
    id: "t-1038",
    code: "SNG-1038",
    desk: "support",
    priority: 3,
    title: "New starter needs email and laptop",
    client: "Fenwick & Co",
    site: "Head office",
    status: "waiting",
    assignee: "u-thandi",
    slaMinutesLeft: 1310,
    slaTotal: 2880,
    openedAgo: "1d",
    openedAt: "2026-11-24T14:30",
    loggedBy: "u-lerato",
    contact: "Jo Fenwick, office manager",
    description: "Set up a mailbox and laptop for a new accountant starting Monday. Waiting for the client to confirm the start date and job title.",
  },

  /* ── Closed ───────────────────────────────────────────────── */
  {
    id: "t-1035",
    code: "SNG-1035",
    desk: "dev",
    priority: 1,
    title: "Login loop after password reset",
    client: "Fenwick & Co",
    status: "released",
    assignee: "u-anika",
    pr: "#479",
    openedAgo: "2d",
    openedAt: "2026-11-23T09:15",
    closedAt: "2026-11-25T13:54",
    loggedBy: "u-lerato",
    contact: "Jo Fenwick, office manager",
    description: "After resetting a password, staff were sent straight back to the sign-in page. Stale session cookie; fixed and released.",
    slaResult: { met: true, marginMin: 340 },
  },
  {
    id: "t-1032",
    code: "SNG-1032",
    desk: "field",
    priority: 2,
    title: "Install access point, admin block",
    client: "Summit College",
    site: "Admin block",
    asset: "AP-07",
    status: "done",
    assignee: "u-sipho",
    km: 12.4,
    openedAgo: "6h",
    openedAt: "2026-11-25T07:30",
    closedAt: "2026-11-25T09:40",
    loggedBy: "u-naledi",
    contact: "Lindiwe Zulu, IT coordinator",
    description: "Mount and configure a new ceiling access point to cover the admin offices. Signed off on site.",
    slaResult: { met: true, marginMin: 290 },
  },
  {
    id: "t-1031",
    code: "SNG-1031",
    desk: "support",
    priority: 1,
    title: "Email bouncing for all staff",
    client: "Summit College",
    status: "done",
    assignee: "u-thandi",
    openedAgo: "1d",
    openedAt: "2026-11-24T08:10",
    closedAt: "2026-11-24T10:22",
    loggedBy: "u-naledi",
    contact: "Lindiwe Zulu, IT coordinator",
    description: "Every outgoing email bounced after a DNS change. The SPF record was missing the new mail host; corrected and verified.",
    slaResult: { met: true, marginMin: 48 },
  },
  {
    id: "t-1029",
    code: "SNG-1029",
    desk: "field",
    priority: 2,
    title: "Rewire the server cabinet",
    client: "Larch Medical Centre",
    site: "Server room",
    status: "done",
    assignee: "u-ruth",
    km: 9.8,
    openedAgo: "2d",
    openedAt: "2026-11-23T11:00",
    closedAt: "2026-11-24T15:20",
    loggedBy: "u-lerato",
    contact: "Dr. Anke Vos",
    description: "Re-patch and label the cabinet, replace two damaged leads, and tidy the power. Customer signed off and rated the visit 5 out of 5.",
    slaResult: { met: true, marginMin: 95 },
  },
  {
    id: "t-1027",
    code: "SNG-1027",
    desk: "field",
    priority: 1,
    title: "Access control panel offline",
    client: "Marula Hotel",
    site: "Staff entrance",
    asset: "Door controller",
    status: "done",
    assignee: "u-jonah",
    km: 18.0,
    openedAgo: "2d",
    openedAt: "2026-11-23T07:45",
    closedAt: "2026-11-23T11:20",
    loggedBy: "u-naledi",
    contact: "Thuli Dlamini, front office",
    description: "Staff entrance wouldn't read cards. The controller's power supply had failed; replaced on site. Traffic on the N1 delayed arrival.",
    slaResult: { met: false, marginMin: 35 },
  },
  {
    id: "t-1030",
    code: "SNG-1030",
    desk: "support",
    priority: 3,
    title: "Printer driver for the accounts PCs",
    client: "Brightside Dental",
    status: "done",
    assignee: "u-thandi",
    openedAgo: "5d",
    openedAt: "2026-11-20T10:00",
    closedAt: "2026-11-21T09:00",
    loggedBy: "u-naledi",
    contact: "Sam Daniels, practice manager",
    description: "Install the new label printer's driver on the two accounts PCs and set it as default for the billing app.",
    slaResult: { met: true, marginMin: 1200 },
  },
  {
    id: "t-1025",
    code: "SNG-1025",
    desk: "dev",
    priority: 3,
    title: "Typo in the invoice PDF footer",
    client: "Fenwick & Co",
    status: "released",
    assignee: "u-chris",
    pr: "#470",
    openedAgo: "7d",
    openedAt: "2026-11-18T09:30",
    closedAt: "2026-11-19T16:00",
    loggedBy: "u-lerato",
    contact: "Jo Fenwick, office manager",
    description: "The VAT number in the invoice footer had two digits swapped. Corrected in the template and released.",
    slaResult: { met: true, marginMin: 2600 },
  },
];

/** The demo's "today". */
export const today = { long: "Wednesday, 25 November", short: "25 Nov" };

/** The demo's "now", in the same local format as `openedAt`. Real data will use the server's clock. */
export const demoNow = "2026-11-25T14:00";

/** Tickets opened per day by desk, last 14 days (oldest first). Today is a partial day. */
export const flow: { day: string; date: string; weekend?: boolean; support: number; field: number; dev: number }[] = [
  { day: "Thu", date: "12 Nov", support: 7, field: 3, dev: 2 },
  { day: "Fri", date: "13 Nov", support: 9, field: 4, dev: 1 },
  { day: "Sat", date: "14 Nov", weekend: true, support: 2, field: 1, dev: 0 },
  { day: "Sun", date: "15 Nov", weekend: true, support: 1, field: 0, dev: 1 },
  { day: "Mon", date: "16 Nov", support: 11, field: 5, dev: 2 },
  { day: "Tue", date: "17 Nov", support: 8, field: 6, dev: 4 },
  { day: "Wed", date: "18 Nov", support: 10, field: 4, dev: 2 },
  { day: "Thu", date: "19 Nov", support: 7, field: 7, dev: 3 },
  { day: "Fri", date: "20 Nov", support: 9, field: 3, dev: 1 },
  { day: "Sat", date: "21 Nov", weekend: true, support: 3, field: 1, dev: 0 },
  { day: "Sun", date: "22 Nov", weekend: true, support: 2, field: 1, dev: 1 },
  { day: "Mon", date: "23 Nov", support: 12, field: 6, dev: 3 },
  { day: "Tue", date: "24 Nov", support: 6, field: 5, dev: 3 },
  { day: "Wed", date: "25 Nov", support: 8, field: 4, dev: 2 },
];

export const openByDesk: Record<Desk, number> = { support: 24, field: 14, dev: 10 };

export const kpis = {
  open: { value: 48, delta: 6, trend: [38, 41, 40, 44, 39, 42, 45, 43, 41, 44, 42, 48] },
  slaAtRisk: { value: 3, nextBreach: "41m" },
  fieldToday: { value: 9, done: 5, enRoute: 2, scheduled: 2 },
  /** Daily road km, same 14 days as `flow` (weekends are quiet) */
  km: { value: 1284, delta: -4, trend: [62, 88, 0, 0, 95, 81, 77, 102, 69, 0, 0, 91, 74, 56] },
};

/** Road distance per technician this month (no GPS tracking — calculated route per trip). */
export const kmByTech: { id: string; km: number; trips: number; sites: number }[] = [
  { id: "u-jonah", km: 312, trips: 31, sites: 22 },
  { id: "u-sipho", km: 276, trips: 28, sites: 19 },
  { id: "u-tom", km: 241, trips: 24, sites: 17 },
  { id: "u-ruth", km: 198, trips: 22, sites: 15 },
  { id: "u-mpho", km: 157, trips: 18, sites: 12 },
  { id: "u-thandi", km: 100, trips: 9, sites: 6 },
];

export type FieldStop = {
  time: string;
  tech: string;
  client: string;
  site: string;
  job: string;
  km: number;
  from: string;
  state: "done" | "en_route" | "on_site" | "scheduled";
};

export const fieldToday: FieldStop[] = [
  { time: "07:50", tech: "u-sipho", client: "Summit College", site: "Admin block", job: "Install access point", km: 12.4, from: "Base", state: "done" },
  { time: "09:15", tech: "u-ruth", client: "Larch Medical", site: "Consulting rooms", job: "Patch VPN firewall rule", km: 9.8, from: "Base", state: "done" },
  { time: "10:40", tech: "u-mpho", client: "Fenwick & Co", site: "Head office", job: "Set up two workstations", km: 15.1, from: "Summit College", state: "on_site" },
  { time: "11:05", tech: "u-jonah", client: "Marula Hotel", site: "Front desk", job: "No dial tone, lines 4–6", km: 18.0, from: "Brightside Dental", state: "en_route" },
  { time: "13:30", tech: "u-tom", client: "Oakridge Logistics", site: "Warehouse B", job: "Replace PoE switch", km: 24.6, from: "Base", state: "scheduled" },
];

export type Activity = {
  id: string;
  kind: "merge" | "checkin" | "call" | "signoff" | "sla";
  text: string;
  meta: string;
  ago: string;
};

export const activity: Activity[] = [
  { id: "a1", kind: "merge", text: "PR #479 merged, so SNG-1035 moved to Fix released", meta: "Fenwick & Co was notified", ago: "6m" },
  { id: "a2", kind: "call", text: "Lerato logged a call from Oakridge Logistics: switch SW-02 is down", meta: "SNG-1043, assigned to Sipho", ago: "14m" },
  { id: "a3", kind: "checkin", text: "Mpho arrived at Fenwick & Co, Head office", meta: "15.1 km from Summit College", ago: "22m" },
  { id: "a4", kind: "sla", text: "SNG-1036 is within 45 minutes of its SLA", meta: "Escalated to Lerato", ago: "31m" },
  { id: "a5", kind: "signoff", text: "Larch Medical signed off SNG-1029", meta: "Rated the visit 5 out of 5", ago: "1h" },
];

export const navCounts = { tickets: 48, field: 9, dev: 10, chat: 6 };
