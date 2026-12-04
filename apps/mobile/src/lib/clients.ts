import { supabase } from "./supabase";

/**
 * Clients, their contacts and sites on the phone (CRM phase 1): the same
 * tables as the console (clients, client_contacts, client_sites), read
 * through RLS. Anyone adds one while logging a call; admins edit on the
 * console.
 */

export type ClientStatus = "active" | "prospect" | "on_hold" | "former";
export type ClientContact = { id: string; name: string; role: string | null; phone: string | null; email: string | null; isPrimary: boolean };
export type AssetHealth = "ok" | "watch" | "fault";
export type SiteAsset = { id: string; siteId: string; name: string; kind: string; makeModel: string | null; serial: string | null; warrantyUntil: string | null; lastServiceOn: string | null; health: AssetHealth; notes: string };
export type ClientSite = { id: string; name: string; address: string | null; suburb: string | null; lat: number | null; lng: number | null; hours: string | null; access: string; assets: SiteAsset[] };
export type Priority5 = "immediate" | "urgent" | "high" | "medium" | "low";
/** What everyone may know about a client's current contract (no money). */
export type ServiceTerms = { contract: string; startsOn: string; endsOn: string | null; renewal: "auto" | "manual" | "none"; supportHours: string | null; slaMinutes: Partial<Record<Priority5, number>> };
export type Client = {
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
  since: string | null;
  contacts: ClientContact[];
  sites: ClientSite[];
  terms: ServiceTerms | null;
};

export const HEALTH: Record<AssetHealth, { label: string; tone: string }> = {
  ok: { label: "Healthy", tone: "#1f7a4d" },
  watch: { label: "Keep an eye on", tone: "#b45309" },
  fault: { label: "Fault", tone: "#b3261e" },
};

export const CLIENT_STATUS: Record<ClientStatus, { label: string; tone: string }> = {
  active: { label: "Active", tone: "#1f7a4d" },
  prospect: { label: "Prospect", tone: "#2f5d8a" },
  on_hold: { label: "On hold", tone: "#b45309" },
  former: { label: "Former", tone: "#5e6a64" },
};

export const monogramOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export const primaryContact = (c: Client) => c.contacts.find((k) => k.isPrimary) ?? c.contacts[0];

export async function loadClients(orgId: string): Promise<Client[]> {
  const { data: termRows } = await supabase.rpc("client_service_terms", { _org: orgId });
  const terms = new Map<string, ServiceTerms>();
  for (const t of (termRows ?? []) as Record<string, unknown>[])
    terms.set(t.client_id as string, {
      contract: t.contract as string,
      startsOn: t.starts_on as string,
      endsOn: (t.ends_on as string | null) ?? null,
      renewal: (t.renewal as ServiceTerms["renewal"]) ?? "manual",
      supportHours: (t.support_hours as string | null) ?? null,
      slaMinutes: (t.sla_minutes as ServiceTerms["slaMinutes"]) ?? {},
    });
  const { data } = await supabase
    .from("clients")
    .select("id, name, industry, status, manager, phone, email, address, notes, tags, since, client_contacts(id, name, role, phone, email, is_primary, archived_at), client_sites(id, name, address, suburb, lat, lng, hours, access_notes, archived_at, site_assets(id, site_id, name, kind, make_model, serial, warranty_until, last_service_on, health, notes, archived_at))")
    .eq("org_id", orgId)
    .is("archived_at", null)
    .order("name")
    .limit(2000);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    industry: (r.industry as string | null) ?? null,
    status: r.status as ClientStatus,
    manager: (r.manager as string | null) ?? null,
    phone: (r.phone as string | null) ?? null,
    email: (r.email as string | null) ?? null,
    address: (r.address as string | null) ?? null,
    notes: (r.notes as string) ?? "",
    tags: (r.tags as string[]) ?? [],
    since: (r.since as string | null) ?? null,
    contacts: ((r.client_contacts ?? []) as Record<string, unknown>[])
      .filter((k) => !k.archived_at)
      .map((k) => ({ id: k.id as string, name: k.name as string, role: (k.role as string | null) ?? null, phone: (k.phone as string | null) ?? null, email: (k.email as string | null) ?? null, isPrimary: Boolean(k.is_primary) }))
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.name.localeCompare(b.name)),
    sites: ((r.client_sites ?? []) as Record<string, unknown>[])
      .filter((s) => !s.archived_at)
      .map((s) => ({ id: s.id as string, name: s.name as string, address: (s.address as string | null) ?? null, suburb: (s.suburb as string | null) ?? null, lat: (s.lat as number | null) ?? null, lng: (s.lng as number | null) ?? null, hours: (s.hours as string | null) ?? null, access: (s.access_notes as string) ?? "",
        assets: ((s.site_assets ?? []) as Record<string, unknown>[])
          .filter((a) => !a.archived_at)
          .map((a) => ({
            id: a.id as string,
            siteId: a.site_id as string,
            name: a.name as string,
            kind: a.kind as string,
            makeModel: (a.make_model as string | null) ?? null,
            serial: (a.serial as string | null) ?? null,
            warrantyUntil: (a.warranty_until as string | null) ?? null,
            lastServiceOn: (a.last_service_on as string | null) ?? null,
            health: a.health as AssetHealth,
            notes: (a.notes as string) ?? "",
          }))
          .sort((x, y) => ["fault", "watch", "ok"].indexOf(x.health) - ["fault", "watch", "ok"].indexOf(y.health) || x.name.localeCompare(y.name)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    terms: terms.get(r.id as string) ?? null,
  }));
}

export async function loadClient(id: string): Promise<Client | null> {
  const { data } = await supabase.from("clients").select("org_id").eq("id", id).maybeSingle();
  if (!data) return null;
  return (await loadClients(data.org_id as string)).find((c) => c.id === id) ?? null;
}

/** Who a call is for, as picked on the New ticket screen. */
export type Where = { clientId: string | null; newClient: string; siteId: string | null; newSite: string; contactId: string | null; newContact: string; newContactPhone: string; assetId: string | null };
export const NO_WHERE: Where = { clientId: null, newClient: "", siteId: null, newSite: "", contactId: null, newContact: "", newContactPhone: "", assetId: null };

/**
 * Turn a pick into ids, adding a new client, site or contact first when
 * one was typed. A name that already exists is reused. Only admins add
 * clients: for everyone else a new name stays as text on the ticket, with
 * who called.
 */
export async function linkWhere(orgId: string, w: Where): Promise<{ client_id: string | null; site_id: string | null; contact_id: string | null; asset_id: string | null; client?: string; site?: string | null; caller?: string } | { error: string }> {
  const clean = (v: string, max: number) => v.replace(/\s+/g, " ").trim().slice(0, max);
  const exact = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);
  let clientId = w.clientId;
  let siteId = w.siteId;
  let contactId = w.contactId;
  const newClient = clean(w.newClient, 120);
  if (!clientId && newClient.length >= 2) {
    const made = await supabase.from("clients").insert({ org_id: orgId, name: newClient }).select("id").single();
    clientId = (made.data?.id as string | undefined) ?? ((await supabase.from("clients").select("id").eq("org_id", orgId).ilike("name", exact(newClient)).limit(1).maybeSingle()).data?.id as string | undefined) ?? null;
    if (!clientId) {
      if (made.error?.code !== "42501") return { error: "That client couldn't be added. Try again." };
      const name = clean(w.newContact, 120);
      return { client_id: null, site_id: null, contact_id: null, asset_id: null, client: newClient, site: clean(w.newSite, 120) || null, caller: [name, name && clean(w.newContactPhone, 40)].filter(Boolean).join(", ") };
    }
  }
  if (!clientId) return { client_id: null, site_id: null, contact_id: null, asset_id: null };
  const newSite = clean(w.newSite, 120);
  if (!siteId && newSite.length >= 2) {
    const made = await supabase.from("client_sites").insert({ org_id: orgId, client_id: clientId, name: newSite }).select("id").single();
    siteId = (made.data?.id as string | undefined) ?? ((await supabase.from("client_sites").select("id").eq("client_id", clientId).ilike("name", exact(newSite)).limit(1).maybeSingle()).data?.id as string | undefined) ?? null;
  }
  const newContact = clean(w.newContact, 120);
  if (!contactId && newContact.length >= 2) {
    const made = await supabase.from("client_contacts").insert({ org_id: orgId, client_id: clientId, name: newContact, phone: clean(w.newContactPhone, 40) || null }).select("id").single();
    contactId = (made.data?.id as string | undefined) ?? null;
  }
  // Equipment only with the site it was picked at (the database checks it belongs there).
  return { client_id: clientId, site_id: siteId, contact_id: contactId, asset_id: siteId && siteId === w.siteId ? w.assetId : null };
}

/* ── Phase 2: the relationship log and equipment ─────────── */

export type ActivityKind = "call" | "meeting" | "email" | "note" | "visit";
export const ACTIVITY_KIND: Record<ActivityKind, { label: string; tone: string }> = {
  call: { label: "Call", tone: "#0d7a57" },
  meeting: { label: "Meeting", tone: "#5b6db5" },
  email: { label: "Email", tone: "#2f5d8a" },
  visit: { label: "Visit", tone: "#b8873a" },
  note: { label: "Note", tone: "#5e6a64" },
};
export type Activity = {
  id: string;
  kind: ActivityKind;
  direction: "in" | "out" | null;
  summary: string;
  body: string;
  happenedAt: string;
  contactId: string | null;
  followUpAt: string | null;
  followUpOwner: string | null;
  followUpDoneAt: string | null;
  createdBy: string | null;
};

const toActivity = (r: Record<string, unknown>): Activity => ({
  id: r.id as string,
  kind: r.kind as ActivityKind,
  direction: (r.direction as "in" | "out" | null) ?? null,
  summary: r.summary as string,
  body: (r.body as string) ?? "",
  happenedAt: r.happened_at as string,
  contactId: (r.contact_id as string | null) ?? null,
  followUpAt: (r.follow_up_at as string | null) ?? null,
  followUpOwner: (r.follow_up_owner as string | null) ?? null,
  followUpDoneAt: (r.follow_up_done_at as string | null) ?? null,
  createdBy: (r.created_by as string | null) ?? null,
});

export async function loadActivities(clientId: string): Promise<Activity[]> {
  const { data } = await supabase.from("client_activities").select("*").eq("client_id", clientId).order("happened_at", { ascending: false }).limit(60);
  return ((data ?? []) as Record<string, unknown>[]).map(toActivity);
}

export async function logActivity(
  orgId: string,
  clientId: string,
  a: { kind: ActivityKind; direction?: "in" | "out" | null; summary: string; contactId?: string | null; followUpAt?: string | null },
): Promise<string | null> {
  const summary = a.summary.replace(/\s+/g, " ").trim().slice(0, 200);
  if (summary.length < 2) return "Say in a line what it was about.";
  const { error } = await supabase.from("client_activities").insert({
    org_id: orgId,
    client_id: clientId,
    kind: a.kind,
    direction: a.kind === "call" || a.kind === "email" ? (a.direction ?? null) : null,
    summary,
    contact_id: a.contactId ?? null,
    follow_up_at: a.followUpAt ?? null,
  });
  return error ? "That didn't save. Try again." : null;
}

export async function setFollowUpDone(id: string, done: boolean): Promise<string | null> {
  const { data, error } = await supabase.from("client_activities").update({ follow_up_done_at: done ? new Date().toISOString() : null }).eq("id", id).select("id");
  return error || !data?.length ? "Only its owner, whoever logged it, or an admin ticks it off." : null;
}

export type FollowUp = { id: string; clientId: string; clientName: string; summary: string; at: string; kind: ActivityKind };
export async function loadMyFollowUps(orgId: string, me: string): Promise<FollowUp[]> {
  const { data } = await supabase
    .from("client_activities")
    .select("id, client_id, summary, follow_up_at, kind, clients(name)")
    .eq("org_id", orgId)
    .eq("follow_up_owner", me)
    .is("follow_up_done_at", null)
    .not("follow_up_at", "is", null)
    .order("follow_up_at")
    .limit(10);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    clientId: r.client_id as string,
    clientName: ((r.clients as { name?: string } | null)?.name ?? "A client") as string,
    summary: r.summary as string,
    at: r.follow_up_at as string,
    kind: r.kind as ActivityKind,
  }));
}

/** On site: set a piece of equipment's health, and optionally mark it serviced today. */
export async function updateAsset(id: string, patch: { health?: AssetHealth; servicedToday?: boolean }): Promise<string | null> {
  const row: Record<string, unknown> = {};
  if (patch.health) row.health = patch.health;
  if (patch.servicedToday) {
    const d = new Date();
    row.last_service_on = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  const { data, error } = await supabase.from("site_assets").update(row).eq("id", id).select("id");
  return error || !data?.length ? "That didn't save. Try again." : null;
}
