"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

/*
 * Clients, contacts and sites (CRM phase 1). Every member may add one
 * (you meet new clients while logging calls); only admins edit or archive.
 * Writes run as the signed-in person, so RLS, the column grants and the
 * tidy-up triggers apply; this re-checks the input first. Support sessions
 * are read only. Nothing is ever deleted.
 */

export type RecordResult = { ok: true; id: string } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const STATUSES = ["active", "prospect", "on_hold", "former"] as const;
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const block = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const id = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const num = (v: unknown, lim: number) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= lim ? v : null);

async function writer() {
  const viewer = await getViewer();
  if (!viewer.workspace) return { error: "Open your workspace first." } as const;
  if (viewer.support) return { error: "Support view is read only." } as const;
  return { viewer, orgId: viewer.workspace.id, admin: viewer.role === "admin" } as const;
}

function explain(error: { code?: string; message?: string } | null, what: string) {
  if (!error) return `That ${what} didn't save. Try again.`;
  if (error.code === "23505") return what === "client" ? "There's already a client with that name." : `This client already has a ${what} with that name.`;
  if (error.code === "42501") return "Only admins change client records.";
  if (/manager/i.test(error.message ?? "")) return "The account manager must be in this workspace.";
  if (error.code === "23514") return "Check the fields: something is too long or not valid.";
  return `That ${what} didn't save. Try again.`;
}

function done(path = "/clients") {
  revalidatePath(path);
  revalidatePath("/sites");
}

/* ── Clients ─────────────────────────────────────────────── */

export async function saveClient(input: Record<string, unknown>): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  const editing = id(input.id);
  if (editing && !w.admin) return { ok: false, error: "Only admins edit clients." };
  const name = line(input.name, 120);
  if (name.length < 2) return { ok: false, error: "Give the client a name (2 to 120 characters)." };
  const email = line(input.email, 160).toLowerCase();
  if (email && !EMAIL.test(email)) return { ok: false, error: "That email address doesn't look right." };
  const since = typeof input.since === "string" && /^\d{4}(-\d{2}-\d{2})?$/.test(input.since) ? (input.since.length === 4 ? `${input.since}-01-01` : input.since) : null;
  const tags = Array.isArray(input.tags) ? [...new Set(input.tags.map((t) => line(t, 30)).filter(Boolean))].slice(0, 12) : [];
  const row = {
    name,
    industry: line(input.industry, 60) || null,
    status: STATUSES.find((s) => s === input.status) ?? "active",
    manager: id(input.manager),
    phone: line(input.phone, 40) || null,
    email: email || null,
    address: line(input.address, 240) || null,
    notes: block(input.notes, 4000),
    tags,
    since,
  };
  const supabase = await createClient();
  const { data, error } = editing
    ? await supabase.from("clients").update(row).eq("id", editing).select("id")
    : await supabase.from("clients").insert({ org_id: w.orgId, ...row }).select("id");
  if (error || !data?.length) return { ok: false, error: explain(error, "client") };
  done();
  return { ok: true, id: data[0]!.id as string };
}

/** Admins archive (or bring back) a client. Its tickets keep it. */
export async function archiveClient(input: { id: unknown; archived: unknown }): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (!w.admin) return { ok: false, error: "Only admins archive clients." };
  const target = id(input.id);
  if (!target) return { ok: false, error: "That client isn't valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("clients").update({ archived_at: input.archived ? new Date().toISOString() : null }).eq("id", target).select("id");
  if (error || !data?.length) return { ok: false, error: explain(error, "client") };
  done();
  return { ok: true, id: target };
}

/* ── Contacts ────────────────────────────────────────────── */

export async function saveContact(input: Record<string, unknown>): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  const editing = id(input.id);
  if (editing && !w.admin) return { ok: false, error: "Only admins edit contacts." };
  const clientId = id(input.clientId);
  if (!editing && !clientId) return { ok: false, error: "Choose the client first." };
  const name = line(input.name, 120);
  if (name.length < 2) return { ok: false, error: "Give the contact a name." };
  const email = line(input.email, 160).toLowerCase();
  if (email && !EMAIL.test(email)) return { ok: false, error: "That email address doesn't look right." };
  const row = { name, role: line(input.role, 80) || null, phone: line(input.phone, 40) || null, email: email || null, notes: block(input.notes, 1000), is_primary: input.isPrimary === true };
  const supabase = await createClient();
  const { data, error } = editing
    ? await supabase.from("client_contacts").update(row).eq("id", editing).select("id")
    : await supabase.from("client_contacts").insert({ org_id: w.orgId, client_id: clientId, ...row }).select("id");
  if (error || !data?.length) return { ok: false, error: explain(error, "contact") };
  done();
  return { ok: true, id: data[0]!.id as string };
}

export async function archiveContact(input: { id: unknown }): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (!w.admin) return { ok: false, error: "Only admins remove contacts." };
  const target = id(input.id);
  if (!target) return { ok: false, error: "That contact isn't valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("client_contacts").update({ archived_at: new Date().toISOString(), is_primary: false }).eq("id", target).select("id");
  if (error || !data?.length) return { ok: false, error: explain(error, "contact") };
  done();
  return { ok: true, id: target };
}

/* ── Sites ───────────────────────────────────────────────── */

export async function saveSite(input: Record<string, unknown>): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  const editing = id(input.id);
  if (editing && !w.admin) return { ok: false, error: "Only admins edit sites." };
  const clientId = id(input.clientId);
  if (!editing && !clientId) return { ok: false, error: "Choose the client first." };
  const name = line(input.name, 120);
  if (name.length < 2) return { ok: false, error: "Give the site a name." };
  const lat = num(input.lat, 90);
  const lng = num(input.lng, 180);
  const row = {
    name,
    address: line(input.address, 240) || null,
    suburb: line(input.suburb, 80) || null,
    lat: lat !== null && lng !== null ? lat : null,
    lng: lat !== null && lng !== null ? lng : null,
    hours: line(input.hours, 120) || null,
    access_notes: block(input.access, 1000),
  };
  const supabase = await createClient();
  const { data, error } = editing
    ? await supabase.from("client_sites").update(row).eq("id", editing).select("id")
    : await supabase.from("client_sites").insert({ org_id: w.orgId, client_id: clientId, ...row }).select("id");
  if (error || !data?.length) return { ok: false, error: explain(error, "site") };
  done();
  return { ok: true, id: data[0]!.id as string };
}

export async function archiveSite(input: { id: unknown }): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (!w.admin) return { ok: false, error: "Only admins remove sites." };
  const target = id(input.id);
  if (!target) return { ok: false, error: "That site isn't valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("client_sites").update({ archived_at: new Date().toISOString() }).eq("id", target).select("id");
  if (error || !data?.length) return { ok: false, error: explain(error, "site") };
  done();
  return { ok: true, id: target };
}

/* ── Phase 2: the relationship log ───────────────────────── */

const KINDS = ["call", "meeting", "email", "note", "visit"] as const;
const when = (v: unknown) => (typeof v === "string" && v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** Log a call, meeting, email, visit or note; anyone in the workspace. The author (or an admin) edits it later. */
export async function logActivity(input: Record<string, unknown>): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  const editing = id(input.id);
  const clientId = id(input.clientId);
  if (!editing && !clientId) return { ok: false, error: "Choose the client first." };
  const kind = KINDS.find((k) => k === input.kind);
  if (!kind) return { ok: false, error: "Choose what it was: a call, meeting, email, visit or note." };
  const summary = line(input.summary, 200);
  if (summary.length < 2) return { ok: false, error: "Say in a line what it was about." };
  const followUpAt = when(input.followUpAt);
  const row = {
    kind,
    direction: (kind === "call" || kind === "email") && (input.direction === "in" || input.direction === "out") ? input.direction : null,
    summary,
    body: block(input.body, 4000),
    happened_at: when(input.happenedAt) ?? new Date().toISOString(),
    contact_id: id(input.contactId),
    ticket_id: id(input.ticketId),
    follow_up_at: followUpAt,
    follow_up_owner: followUpAt ? id(input.followUpOwner) : null,
  };
  const supabase = await createClient();
  const { data, error } = editing
    ? await supabase.from("client_activities").update(row).eq("id", editing).select("id")
    : await supabase.from("client_activities").insert({ org_id: w.orgId, client_id: clientId, ...row }).select("id");
  if (error || !data?.length) {
    const msg = error?.message ?? "";
    return { ok: false, error: /contact|ticket|owner/i.test(msg) ? msg : error?.code === "42501" ? "Only whoever logged it (or an admin) edits this." : "That didn't save. Try again." };
  }
  return { ok: true, id: data[0]!.id as string };
}

/** Tick a follow-up off (or back on): its owner, the author or an admin. */
export async function setFollowUpDone(input: { id: unknown; done: unknown }): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  const target = id(input.id);
  if (!target) return { ok: false, error: "That follow-up isn't valid." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("client_activities")
    .update({ follow_up_done_at: input.done ? new Date().toISOString() : null })
    .eq("id", target)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "Only its owner, whoever logged it, or an admin ticks it off." };
  return { ok: true, id: target };
}

/* ── Phase 2: contracts (admins) ─────────────────────────── */

const PRIOS = ["immediate", "urgent", "high", "medium", "low"] as const;

export async function saveContract(input: Record<string, unknown>): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (!w.admin) return { ok: false, error: "Only admins manage contracts." };
  const editing = id(input.id);
  const clientId = id(input.clientId);
  if (!editing && !clientId) return { ok: false, error: "Choose the client first." };
  const name = line(input.name, 120);
  if (name.length < 2) return { ok: false, error: "Name the contract, for example Managed services 2027." };
  const startsOn = day(input.startsOn) ?? new Date().toISOString().slice(0, 10);
  const endsOn = day(input.endsOn);
  if (endsOn && endsOn < startsOn) return { ok: false, error: "It can't end before it starts." };
  const rawValue = typeof input.value === "string" ? input.value.replace(/[\s,]/g, "") : "";
  const value = rawValue ? Number(rawValue) : null;
  if (value !== null && (!Number.isFinite(value) || value < 0 || value > 1e9)) return { ok: false, error: "Check the value." };
  const sla: Record<string, number> = {};
  const raw = (input.sla && typeof input.sla === "object" ? input.sla : {}) as Record<string, unknown>;
  for (const p of PRIOS) {
    const m = Number(raw[p]);
    if (raw[p] !== "" && raw[p] != null && Number.isFinite(m) && m >= 5 && m <= 43200) sla[p] = Math.round(m);
  }
  const row = {
    name,
    starts_on: startsOn,
    ends_on: endsOn,
    renewal: (["auto", "manual", "none"] as const).find((x) => x === input.renewal) ?? "manual",
    value_cents: value === null ? null : Math.round(value * 100),
    billing: (["monthly", "annual", "once"] as const).find((x) => x === input.billing) ?? "monthly",
    support_hours: line(input.supportHours, 80) || null,
    sla_minutes: sla,
    notes: block(input.notes, 2000),
  };
  const supabase = await createClient();
  const { data, error } = editing
    ? await supabase.from("client_contracts").update(row).eq("id", editing).select("id")
    : await supabase.from("client_contracts").insert({ org_id: w.orgId, client_id: clientId, ...row }).select("id");
  if (error || !data?.length) return { ok: false, error: explain(error, "contract") };
  done();
  return { ok: true, id: data[0]!.id as string };
}

export async function archiveContract(input: { id: unknown }): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (!w.admin) return { ok: false, error: "Only admins manage contracts." };
  const target = id(input.id);
  if (!target) return { ok: false, error: "That contract isn't valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("client_contracts").update({ archived_at: new Date().toISOString() }).eq("id", target).select("id");
  if (error || !data?.length) return { ok: false, error: explain(error, "contract") };
  done();
  return { ok: true, id: target };
}

/* ── Phase 2: equipment at a site ────────────────────────── */

const ASSET_KINDS = ["phone", "line", "network", "wifi", "server", "security", "printer", "av", "computer", "other"] as const;

/** Anyone adds or updates equipment (technicians on site); only admins remove it. */
export async function saveAsset(input: Record<string, unknown>): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  const editing = id(input.id);
  const siteId = id(input.siteId);
  if (!editing && !siteId) return { ok: false, error: "Choose the site first." };
  const name = line(input.name, 120);
  if (name.length < 2) return { ok: false, error: "Name it, for example Core switch." };
  const row = {
    name,
    kind: ASSET_KINDS.find((k) => k === input.kind) ?? "other",
    make_model: line(input.makeModel, 120) || null,
    serial: line(input.serial, 80) || null,
    installed_on: day(input.installedOn),
    warranty_until: day(input.warrantyUntil),
    last_service_on: day(input.lastServiceOn),
    health: (["ok", "watch", "fault"] as const).find((h) => h === input.health) ?? "ok",
    notes: block(input.notes, 1000),
  };
  const supabase = await createClient();
  const { data, error } = editing
    ? await supabase.from("site_assets").update(row).eq("id", editing).select("id")
    : await supabase.from("site_assets").insert({ org_id: w.orgId, site_id: siteId, ...row }).select("id");
  if (error || !data?.length) return { ok: false, error: explain(error, "piece of equipment") };
  done();
  return { ok: true, id: data[0]!.id as string };
}

export async function archiveAsset(input: { id: unknown }): Promise<RecordResult> {
  const w = await writer();
  if ("error" in w) return { ok: false, error: w.error! };
  if (!w.admin) return { ok: false, error: "Only admins remove equipment." };
  const target = id(input.id);
  if (!target) return { ok: false, error: "That equipment isn't valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("site_assets").update({ archived_at: new Date().toISOString() }).eq("id", target).select("id");
  if (error || !data?.length) return { ok: false, error: explain(error, "piece of equipment") };
  done();
  return { ok: true, id: target };
}
