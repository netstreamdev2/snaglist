import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * Logging a ticket, shared by the console's form (app/actions/tickets.ts)
 * and Snag AI (app/api/ai/act). Writes run through the client it's given,
 * which always acts as the signed-in person: RLS, the column grants and the
 * ticket triggers (number, SLA due time, history, alerts) apply exactly as
 * when someone fills in the form by hand.
 */

export type LogTicketResult = { ok: true; id: string; number: number; warning?: string } | { ok: false; error: string };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DESKS = ["support", "field", "dev"] as const;
export const PRIORITIES = ["immediate", "urgent", "high", "medium", "low"] as const;
export const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** A name matched exactly (any case) by ILIKE: its wildcards escaped. */
export const likeExact = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

/**
 * Turn the picker's choice into ids, making a new client, site or contact
 * first when one was typed. A name that already exists (another tab made it
 * a moment ago) is reused, not duplicated. Only admins add clients: for
 * everyone else a new name stays as text on the ticket, with who called.
 */
export async function linkWhere(supabase: SupabaseClient, orgId: string, raw: unknown): Promise<{ client_id: string | null; site_id: string | null; contact_id: string | null; asset_id: string | null; client?: string; site?: string | null; caller?: string } | { error: string }> {
  const w = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pick = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
  let clientId = pick(w.clientId);
  let siteId = pick(w.siteId);
  let contactId = pick(w.contactId);
  const newClient = clean(w.newClient, 120);
  const newSite = clean(w.newSite, 120);
  const newContact = clean(w.newContact, 120);
  const newPhone = clean(w.newContactPhone, 40);

  if (!clientId && newClient.length >= 2) {
    const made = await supabase.from("clients").insert({ org_id: orgId, name: newClient }).select("id").single();
    if (made.data) clientId = made.data.id as string;
    else {
      const found = await supabase.from("clients").select("id").eq("org_id", orgId).ilike("name", likeExact(newClient)).limit(1).maybeSingle();
      if (!found.data) {
        if (made.error?.code !== "42501") return { error: "That client couldn't be added. Try again." };
        return { client_id: null, site_id: null, contact_id: null, asset_id: null, client: newClient, site: newSite || null, caller: [newContact, newContact && newPhone].filter(Boolean).join(", ") };
      }
      clientId = found.data.id as string;
    }
  }
  if (!clientId) return { client_id: null, site_id: null, contact_id: null, asset_id: null };
  if (!siteId && newSite.length >= 2) {
    const made = await supabase.from("client_sites").insert({ org_id: orgId, client_id: clientId, name: newSite }).select("id").single();
    siteId = (made.data?.id as string | undefined) ?? ((await supabase.from("client_sites").select("id").eq("client_id", clientId).ilike("name", likeExact(newSite)).limit(1).maybeSingle()).data?.id as string | undefined) ?? null;
  }
  if (!contactId && newContact.length >= 2) {
    const made = await supabase.from("client_contacts").insert({ org_id: orgId, client_id: clientId, name: newContact, phone: newPhone || null }).select("id").single();
    contactId = (made.data?.id as string | undefined) ?? null;
  }
  // Equipment only with its own site (the database checks it belongs there).
  const assetId = siteId && siteId === pick(w.siteId) ? pick(w.assetId) : null;
  return { client_id: clientId, site_id: siteId, contact_id: contactId, asset_id: assetId };
}

/** Someone who called but isn't a contact yet: kept at the end of the details. */
const withCaller = (details: string, caller?: string) => {
  if (!caller) return details;
  const line = `Called by: ${caller}`;
  return details ? `${details.slice(0, 3998 - line.length)}\n\n${line}` : line;
};

export async function logTicketWith(
  supabase: SupabaseClient,
  orgId: string,
  input: { desk: unknown; title: unknown; details: unknown; category: unknown; priority: unknown; where?: unknown; team: unknown; lead: unknown; private?: unknown; viewers?: unknown },
): Promise<LogTicketResult> {
  const desk = DESKS.find((d) => d === input.desk);
  if (!desk) return { ok: false, error: "Choose a desk." };
  const title = clean(input.title, 140);
  if (title.length < 3) return { ok: false, error: "Give it a title of 3 to 140 characters." };
  const details = typeof input.details === "string" ? input.details.trim().slice(0, 4000) : "";
  const priority = PRIORITIES.find((p) => p === input.priority);
  if (!priority) return { ok: false, error: "Choose a priority." };
  const category = clean(input.category, 60) || null;
  const team = Array.isArray(input.team) ? [...new Set(input.team.filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, 12) : [];
  const lead = typeof input.lead === "string" && team.includes(input.lead) ? input.lead : (team[0] ?? null);
  // Private (2026-12-08): only whoever logs it, its team and the people picked open it (the database enforces it).
  const isPrivate = input.private === true;
  const viewers = isPrivate && Array.isArray(input.viewers) ? [...new Set(input.viewers.filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, 30) : [];

  const links = await linkWhere(supabase, orgId, input.where);
  if ("error" in links) return { ok: false, error: links.error };
  const { caller, ...where } = links;
  const { data, error } = await supabase.from("tickets").insert({ org_id: orgId, desk, title, details: withCaller(details, caller), priority, category, private: isPrivate, ...where }).select("id, number").single();
  if (error || !data) {
    return { ok: false, error: error?.code === "23503" ? "That category isn't in this workspace's list." : error?.code === "23514" ? "Check the title and the other fields." : "That didn't save. Try again." };
  }
  let warning: string | undefined;
  if (isPrivate && viewers.length) {
    const { error: shareError } = await supabase.rpc("set_ticket_privacy", { _ticket: data.id, _private: true, _viewers: viewers });
    if (shareError) warning = "The ticket is logged and private, but the people you picked weren't added. Add them from the ticket.";
  }
  if (team.length) {
    const { error: teamError } = await supabase.rpc("set_ticket_assignees", { _ticket: data.id, _people: team, _lead: lead });
    if (teamError) warning = `${teamError.message?.includes("Only") ? teamError.message : "The team didn't save."} The ticket is logged; an admin can assign it.`;
  }
  return { ok: true, id: data.id as string, number: data.number as number, warning };
}
