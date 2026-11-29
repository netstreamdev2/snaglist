/*
 * Clients, their contacts and their sites, as the console draws them
 * (CRM phase 1). Read from the clients / client_contacts / client_sites
 * tables through RLS; see lib/clients-data.ts.
 */

export type ClientStatus = "active" | "prospect" | "on_hold" | "former";

export type ClientContact = {
  id: string;
  clientId: string;
  name: string;
  role: string | null;
  phone: string | null;
  email: string | null;
  notes: string;
  isPrimary: boolean;
};

export type ClientSite = {
  id: string;
  clientId: string;
  name: string;
  address: string | null;
  suburb: string | null;
  lat: number | null;
  lng: number | null;
  hours: string | null;
  access: string;
  assets: SiteAsset[];
};

export type ClientRecord = {
  id: string;
  name: string;
  industry: string | null;
  status: ClientStatus;
  manager: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string;
  tags: string[];
  /** "YYYY-MM-DD" */
  since: string | null;
  createdAt: string;
  archived: boolean;
  contacts: ClientContact[];
  sites: ClientSite[];
  /** The current contract's service terms, if any. */
  terms: ServiceTerms | null;
  /** Every contract (admins only; empty for everyone else). */
  contracts: ClientContract[];
};

export const CLIENT_STATUS: Record<ClientStatus, { label: string; tone: string }> = {
  active: { label: "Active", tone: "#1f7a4d" },
  prospect: { label: "Prospect", tone: "#2f5d8a" },
  on_hold: { label: "On hold", tone: "#b45309" },
  former: { label: "Former", tone: "#5e6a64" },
};

/** "Marula Hotel" → "MH", "Fenwick & Co" → "F&". */
export const monogramOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export const primaryContact = (c: ClientRecord) => c.contacts.find((k) => k.isPrimary) ?? c.contacts[0];

/* ── Phase 2: the relationship, the contract, the equipment ── */

export type ActivityKind = "call" | "meeting" | "email" | "note" | "visit";

export type ClientActivity = {
  id: string;
  clientId: string;
  contactId: string | null;
  ticketId: string | null;
  kind: ActivityKind;
  direction: "in" | "out" | null;
  summary: string;
  body: string;
  happenedAt: string;
  followUpAt: string | null;
  followUpOwner: string | null;
  followUpDoneAt: string | null;
  createdBy: string | null;
};

export const ACTIVITY_KIND: Record<ActivityKind, { label: string; verb: string; tone: string }> = {
  call: { label: "Call", verb: "called", tone: "#0d7a57" },
  meeting: { label: "Meeting", verb: "met", tone: "#5b6db5" },
  email: { label: "Email", verb: "emailed", tone: "#2f5d8a" },
  visit: { label: "Visit", verb: "visited", tone: "#b8873a" },
  note: { label: "Note", verb: "noted", tone: "#5e6a64" },
};

/** What everyone may know about a client's current contract (no money). */
export type ServiceTerms = {
  clientId: string;
  contract: string;
  startsOn: string;
  endsOn: string | null;
  renewal: "auto" | "manual" | "none";
  supportHours: string | null;
  /** Minutes per priority that override the workspace SLA. */
  slaMinutes: Partial<Record<"immediate" | "urgent" | "high" | "medium" | "low", number>>;
};

/** The full contract: admins only. */
export type ClientContract = ServiceTerms & { id: string; valueCents: number | null; billing: "monthly" | "annual" | "once"; notes: string; archived: boolean };

export type AssetKind = "phone" | "line" | "network" | "wifi" | "server" | "security" | "printer" | "av" | "computer" | "other";
export type AssetHealth = "ok" | "watch" | "fault";

export type SiteAsset = {
  id: string;
  siteId: string;
  clientId: string | null;
  name: string;
  kind: AssetKind;
  makeModel: string | null;
  serial: string | null;
  installedOn: string | null;
  warrantyUntil: string | null;
  lastServiceOn: string | null;
  health: AssetHealth;
  notes: string;
};

export const ASSET_KIND: Record<AssetKind, string> = {
  network: "Network",
  wifi: "Wi-Fi",
  server: "Server",
  phone: "Phones",
  line: "Line",
  security: "Security",
  printer: "Printer",
  av: "Audio-visual",
  computer: "Computer",
  other: "Other",
};

export const HEALTH: Record<AssetHealth, { label: string; tone: string }> = {
  ok: { label: "Healthy", tone: "#1f7a4d" },
  watch: { label: "Keep an eye on", tone: "#b45309" },
  fault: { label: "Fault", tone: "#b3261e" },
};

/** Whole days from today (local) to a "YYYY-MM-DD" date; negative when past. */
export function daysUntil(day: string, nowMs: number) {
  const [y, m, d] = day.split("-").map(Number);
  const target = Date.UTC(y!, (m ?? 1) - 1, d ?? 1);
  const now = new Date(nowMs);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86400000);
}
