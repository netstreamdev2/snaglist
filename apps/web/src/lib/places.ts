/**
 * Demo clients, sites and assets. Fictional businesses placed in real
 * Gauteng suburbs so the map has somewhere true to point. Shaped like
 * the future Supabase tables (clients → sites → assets, all org-scoped).
 */
import { isClosed, tickets, type Ticket } from "./mock-data";
import { slaState } from "@/components/ui/primitives";

export type Tier = "Gold" | "Silver" | "Bronze";
export type AssetKind = "phone" | "line" | "network" | "wifi" | "server" | "security" | "printer" | "av";
export type Health = "ok" | "watch" | "fault";

export type Client = {
  id: string;
  name: string;
  monogram: string;
  industry: string;
  tier: Tier;
  /** Response target in hours for urgent calls */
  slaHours: number;
  since: number;
  contact: { name: string; role: string; phone: string };
};

export type Site = {
  id: string;
  clientId: string;
  name: string;
  /** Other names tickets use for parts of this site */
  areas: string[];
  address: string;
  suburb: string;
  lat: number;
  lng: number;
  /** Road distance from the Netstream base (calculated route, not GPS) */
  kmFromBase: number;
  hours: string;
  access: string;
};

export type Asset = {
  id: string;
  siteId: string;
  name: string;
  kind: AssetKind;
  model: string;
  serial: string;
  installed: string;
  lastService: string;
  warrantyUntil: string;
  health: Health;
  note?: string;
};

export const base = { name: "Netstream base", address: "Waterfall Corner, Midrand", lat: -25.999, lng: 28.127 };

export const clients: Client[] = [
  { id: "c-brightside", name: "Brightside Dental", monogram: "BD", industry: "Healthcare", tier: "Silver", slaHours: 4, since: 2021, contact: { name: "Sam Daniels", role: "Practice manager", phone: "011 555 0142" } },
  { id: "c-marula", name: "Marula Hotel", monogram: "MH", industry: "Hospitality", tier: "Gold", slaHours: 3, since: 2019, contact: { name: "Thuli Dlamini", role: "Front office manager", phone: "011 555 0178" } },
  { id: "c-oakridge", name: "Oakridge Logistics", monogram: "OL", industry: "Logistics", tier: "Gold", slaHours: 4, since: 2020, contact: { name: "Ravi Pillay", role: "Warehouse manager", phone: "011 555 0193" } },
  { id: "c-larch", name: "Larch Medical Centre", monogram: "LM", industry: "Healthcare", tier: "Silver", slaHours: 8, since: 2022, contact: { name: "Dr. Anke Vos", role: "Practice owner", phone: "011 555 0127" } },
  { id: "c-fenwick", name: "Fenwick & Co", monogram: "F&", industry: "Professional services", tier: "Bronze", slaHours: 24, since: 2018, contact: { name: "Jo Fenwick", role: "Office manager", phone: "011 555 0165" } },
  { id: "c-summit", name: "Summit College", monogram: "SC", industry: "Education", tier: "Gold", slaHours: 4, since: 2017, contact: { name: "Lindiwe Zulu", role: "IT coordinator", phone: "011 555 0110" } },
];

export const sites: Site[] = [
  { id: "s-brightside-main", clientId: "c-brightside", name: "Main St practice", areas: ["Reception"], address: "14 Main Road", suburb: "Randburg", lat: -26.0936, lng: 27.9987, kmFromBase: 28.4, hours: "Mon–Sat 07:30–18:00", access: "Park at the back; reception has the comms cupboard key." },
  { id: "s-marula", clientId: "c-marula", name: "Marula Hotel", areas: ["Front desk", "Staff entrance", "Lobby"], address: "88 Rivonia Road", suburb: "Sandton", lat: -26.1076, lng: 28.0567, kmFromBase: 20.6, hours: "Open 24 hours", access: "Sign in at security. Ask for the duty manager." },
  { id: "s-oakridge-wh", clientId: "c-oakridge", name: "Warehouse B", areas: ["Server room"], address: "7 Electron Avenue", suburb: "Isando", lat: -26.1427, lng: 28.204, kmFromBase: 24.6, hours: "Mon–Fri 06:00–22:00", access: "Hi-vis and safety boots past the yellow line." },
  { id: "s-oakridge-ho", clientId: "c-oakridge", name: "Head office", areas: [], address: "21 Nicol Road", suburb: "Bedfordview", lat: -26.1786, lng: 28.1336, kmFromBase: 31.8, hours: "Mon–Fri 08:00–17:00", access: "Visitor bays on the ground floor." },
  { id: "s-larch", clientId: "c-larch", name: "Larch Medical Centre", areas: ["Consulting rooms", "Server room"], address: "3 Cedar Avenue", suburb: "Fourways", lat: -26.0157, lng: 28.0076, kmFromBase: 18.3, hours: "Mon–Fri 07:00–19:00", access: "Use the staff door; no work in consulting rooms during sessions." },
  { id: "s-fenwick", clientId: "c-fenwick", name: "Head office", areas: ["Boardroom"], address: "12 Baker Street", suburb: "Rosebank", lat: -26.146, lng: 28.0416, kmFromBase: 27.2, hours: "Mon–Fri 08:00–17:30", access: "Third floor. Reception has the boardroom booking sheet." },
  { id: "s-summit-main", clientId: "c-summit", name: "Main campus", areas: ["Admin block"], address: "1 Main Road", suburb: "Bryanston", lat: -26.0577, lng: 28.023, kmFromBase: 22.1, hours: "Mon–Fri 07:00–16:00", access: "Report to the admin block first; lessons run until 14:30." },
  { id: "s-summit-rosebank", clientId: "c-summit", name: "Rosebank campus", areas: [], address: "40 Tyrwhitt Avenue", suburb: "Rosebank", lat: -26.1485, lng: 28.0447, kmFromBase: 28.0, hours: "Mon–Fri 07:00–16:00", access: "The fibre box is in the basement plant room." },
];

const a = (id: string, siteId: string, name: string, kind: AssetKind, model: string, installed: string, lastService: string, warrantyUntil: string, health: Health = "ok", note?: string): Asset => ({
  id,
  siteId,
  name,
  kind,
  model,
  serial: `SN-${id.slice(2).toUpperCase().replace(/-/g, "")}`,
  installed,
  lastService,
  warrantyUntil,
  health,
  note,
});

export const assets: Asset[] = [
  a("a-bd-pbx", "s-brightside-main", "PBX", "phone", "Yeastar P560", "2021-03", "2026-08-14", "2027-03", "fault", "Rebooted after a power dip; handsets show 'No service'."),
  a("a-bd-line3", "s-brightside-main", "Line 3", "line", "Analogue line", "2021-03", "2026-06-02", "—", "watch"),
  a("a-bd-router", "s-brightside-main", "Edge router", "network", "MikroTik RB5009", "2023-01", "2026-09-30", "2028-01"),
  a("a-bd-label", "s-brightside-main", "Label printer", "printer", "Zebra ZD421", "2026-11", "2026-11-21", "2029-11"),

  a("a-mh-lines", "s-marula", "Lines 4–6", "line", "Front desk lines", "2019-05", "2026-07-11", "—", "fault", "Dead after lobby building work."),
  a("a-mh-pbx", "s-marula", "Hotel PBX", "phone", "3CX on Dell R250", "2022-02", "2026-10-03", "2027-02"),
  a("a-mh-door", "s-marula", "Door controller", "security", "Impro IXP400", "2020-08", "2026-11-23", "2026-12", "watch", "Power supply replaced on 23 Nov; warranty ends in December."),
  a("a-mh-nvr", "s-marula", "CCTV recorder", "security", "Hikvision NVR 32ch", "2021-09", "2026-09-18", "2026-09", "watch", "Out of warranty."),
  a("a-mh-wifi", "s-marula", "Guest Wi-Fi controller", "wifi", "UniFi Cloud Key G2", "2023-04", "2026-10-29", "2026-04"),
  a("a-mh-core", "s-marula", "Core switch", "network", "Aruba 2930F 48G", "2022-02", "2026-10-03", "2032-02"),

  a("a-ol-sw02", "s-oakridge-wh", "SW-02", "network", "24-port PoE switch", "2020-06", "2026-03-10", "2025-06", "fault", "Ports 12–24 dropping power; replacement in stock."),
  a("a-ol-scan", "s-oakridge-wh", "Scanner access points", "wifi", "6 × Aruba AP-505", "2022-11", "2026-08-21", "2027-11"),
  a("a-ol-wms", "s-oakridge-wh", "WMS server", "server", "Dell PowerEdge R450", "2022-11", "2026-10-15", "2027-11"),
  a("a-ol-fw", "s-oakridge-ho", "Firewall", "network", "FortiGate 60F", "2023-03", "2026-10-15", "2028-03"),
  a("a-ol-files", "s-oakridge-ho", "File server", "server", "Synology RS1221+", "2021-07", "2026-07-02", "2026-07", "watch", "Disk 3 reporting reallocated sectors."),
  a("a-ol-mfp", "s-oakridge-ho", "Finance printer", "printer", "Kyocera M3655", "2022-01", "2026-09-05", "2027-01"),

  a("a-lm-fw", "s-larch", "Firewall and VPN", "network", "Sophos XGS 116", "2022-05", "2026-11-17", "2027-05", "watch", "VPN sessions dropping after the last update."),
  a("a-lm-cab", "s-larch", "Server cabinet", "server", "Rewired 24 Nov", "2022-05", "2026-11-24", "—"),
  a("a-lm-nas", "s-larch", "Backup NAS", "server", "QNAP TS-464", "2023-02", "2026-10-01", "2028-02"),
  a("a-lm-ap", "s-larch", "Wi-Fi access points", "wifi", "3 × UniFi U6 Pro", "2022-05", "2026-06-30", "2027-05"),

  a("a-fw-screen", "s-fenwick", "Boardroom screen", "av", "Samsung QM75C", "2026-11", "—", "2029-11", "ok", "Awaiting mounting and cabling."),
  a("a-fw-switch", "s-fenwick", "Office switch", "network", "UniFi USW-24-PoE", "2021-04", "2026-05-20", "2026-04"),
  a("a-fw-mfp", "s-fenwick", "Office printer", "printer", "HP LaserJet M480", "2020-10", "2026-08-08", "2025-10", "watch", "Fuser near end of life."),

  a("a-sc-ap07", "s-summit-main", "AP-07, admin block", "wifi", "UniFi U7 Pro", "2026-11", "2026-11-25", "2029-11"),
  a("a-sc-core", "s-summit-main", "Core switch", "network", "Aruba CX 6100", "2023-01", "2026-09-12", "2033-01"),
  a("a-sc-lab", "s-summit-main", "Computer lab servers", "server", "2 × HPE DL20", "2021-01", "2026-04-18", "2026-01", "watch", "Out of warranty; replacement quoted."),
  a("a-sc-proj", "s-summit-main", "Hall projector", "av", "Epson EB-L630U", "2022-07", "2026-02-10", "2027-07"),
  a("a-sc-fibre", "s-summit-rosebank", "Fibre line", "line", "FTTB · 200 Mbps", "2024-02", "2026-03-04", "—", "fault", "No light on the line; fault logged with Openserve."),
  a("a-sc-rb-switch", "s-summit-rosebank", "Campus switch", "network", "UniFi USW-Pro-24", "2024-02", "2026-03-04", "2029-02"),
];

/* ── Lookups ─────────────────────────────────────────────── */

export const clientById = (id: string) => clients.find((c) => c.id === id);
export const siteById = (id: string) => sites.find((s) => s.id === id);
export const sitesOf = (clientId: string) => sites.filter((s) => s.clientId === clientId);
export const assetsAt = (siteId: string) => assets.filter((x) => x.siteId === siteId);
export const assetsOf = (clientId: string) => assets.filter((x) => siteById(x.siteId)?.clientId === clientId);

/** Tickets for a client, matched by name. Real data will use foreign keys. */
export const ticketsOf = (client: Client) => tickets.filter((t) => t.client === client.name);

/** Tickets at a site: same client, and the ticket names the site or one of its areas. */
export function ticketsAt(site: Site): Ticket[] {
  const client = clientById(site.clientId);
  if (!client) return [];
  return ticketsOf(client).filter((t) => t.site && (t.site === site.name || site.areas.includes(t.site)));
}

export const openTicketsAt = (site: Site) => ticketsAt(site).filter((t) => !isClosed(t.status));

/** A site's state on the map: the worst of its equipment and its open SLAs. */
export function siteHealth(site: Site): Health {
  const kit = assetsAt(site.id).map((x) => x.health);
  const slas = openTicketsAt(site)
    .filter((t) => t.slaMinutesLeft !== undefined && t.slaTotal && t.status !== "third_party")
    .map((t) => slaState(t.slaMinutesLeft!, t.slaTotal!));
  if (kit.includes("fault") || slas.includes("breach")) return "fault";
  if (kit.includes("watch") || slas.includes("risk")) return "watch";
  return "ok";
}

/** Share of closed tickets that met their SLA, or null if none have closed yet. */
export function slaMetRate(client: Client) {
  const closed = ticketsOf(client).filter((t) => t.slaResult);
  if (!closed.length) return null;
  return Math.round((closed.filter((t) => t.slaResult?.met).length / closed.length) * 100);
}

export const healthLabel: Record<Health, string> = { ok: "Healthy", watch: "Keep an eye on", fault: "Fault" };
