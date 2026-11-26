/**
 * Demo data for the first UI pass. Everything here is fictional.
 * It mirrors the shape the Supabase tables will have, so swapping
 * in real queries later is a data-layer change, not a UI rewrite.
 */

export type Desk = "support" | "field" | "dev";
export type Priority = 1 | 2 | 3;
export type TicketStatus = "new" | "in_progress" | "waiting" | "en_route" | "in_review" | "released" | "done";

export type Person = {
  id: string;
  name: string;
  initials: string;
  role: string;
  /** Hue for the avatar's tint — taken from the brand ramps, not the desk colours */
  tint: "forest" | "sand" | "moss" | "clay";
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
  en_route: { label: "On the way" },
  in_review: { label: "PR in review" },
  released: { label: "Fix released" },
  done: { label: "Signed off" },
};

export const tickets: Ticket[] = [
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
  },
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
  },
];

/** The demo's "today". */
export const today = { long: "Wednesday, 25 November", short: "25 Nov" };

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

export const navCounts = { tickets: 48, field: 9, dev: 10 };
