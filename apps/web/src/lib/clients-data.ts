import { createClient } from "@/lib/supabase/server";
import type { ClientContact, ClientContract, ClientRecord, ClientSite, ClientStatus, ServiceTerms, SiteAsset } from "./client-types";

/**
 * The workspace's clients with their contacts and sites, read as the
 * signed-in person (RLS: members, and support with live access). Archived
 * contacts and sites are left out; archived clients only when asked.
 */
export async function loadClients(orgId: string, { archived = false, admin = false } = {}): Promise<ClientRecord[]> {
  const supabase = await createClient();
  const [termsRes, contractsRes] = await Promise.all([
    supabase.rpc("client_service_terms", { _org: orgId }),
    admin ? supabase.from("client_contracts").select("*").eq("org_id", orgId).order("starts_on", { ascending: false }) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);
  const terms = new Map<string, ServiceTerms>();
  for (const r of (termsRes.data ?? []) as Record<string, unknown>[]) terms.set(r.client_id as string, toTerms(r));
  const contracts = ((contractsRes.data ?? []) as Record<string, unknown>[]).map(
    (r): ClientContract => ({ ...toTerms(r), id: r.id as string, valueCents: (r.value_cents as number | null) ?? null, billing: r.billing as ClientContract["billing"], notes: (r.notes as string) ?? "", archived: Boolean(r.archived_at) }),
  );
  let q = supabase
    .from("clients")
    .select(
      "id, name, industry, status, manager, phone, email, address, notes, tags, since, created_at, archived_at, client_contacts(id, client_id, name, role, phone, email, notes, is_primary, archived_at), client_sites(id, client_id, name, address, suburb, lat, lng, hours, access_notes, archived_at, site_assets(id, site_id, client_id, name, kind, make_model, serial, installed_on, warranty_until, last_service_on, health, notes, archived_at))",
    )
    .eq("org_id", orgId)
    .order("name")
    .limit(2000);
  if (!archived) q = q.is("archived_at", null);
  const { data } = await q;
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
    createdAt: r.created_at as string,
    archived: Boolean(r.archived_at),
    contacts: ((r.client_contacts ?? []) as Record<string, unknown>[])
      .filter((k) => !k.archived_at)
      .map(
        (k): ClientContact => ({
          id: k.id as string,
          clientId: k.client_id as string,
          name: k.name as string,
          role: (k.role as string | null) ?? null,
          phone: (k.phone as string | null) ?? null,
          email: (k.email as string | null) ?? null,
          notes: (k.notes as string) ?? "",
          isPrimary: Boolean(k.is_primary),
        }),
      )
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.name.localeCompare(b.name)),
    sites: ((r.client_sites ?? []) as Record<string, unknown>[])
      .filter((s) => !s.archived_at)
      .map(
        (s): ClientSite => ({
          id: s.id as string,
          clientId: s.client_id as string,
          name: s.name as string,
          address: (s.address as string | null) ?? null,
          suburb: (s.suburb as string | null) ?? null,
          lat: (s.lat as number | null) ?? null,
          lng: (s.lng as number | null) ?? null,
          hours: (s.hours as string | null) ?? null,
          access: (s.access_notes as string) ?? "",
          assets: ((s.site_assets ?? []) as Record<string, unknown>[])
            .filter((a) => !a.archived_at)
            .map(
              (a): SiteAsset => ({
                id: a.id as string,
                siteId: a.site_id as string,
                clientId: (a.client_id as string | null) ?? null,
                name: a.name as string,
                kind: a.kind as SiteAsset["kind"],
                makeModel: (a.make_model as string | null) ?? null,
                serial: (a.serial as string | null) ?? null,
                installedOn: (a.installed_on as string | null) ?? null,
                warrantyUntil: (a.warranty_until as string | null) ?? null,
                lastServiceOn: (a.last_service_on as string | null) ?? null,
                health: a.health as SiteAsset["health"],
                notes: (a.notes as string) ?? "",
              }),
            )
            .sort((x, y) => ["fault", "watch", "ok"].indexOf(x.health) - ["fault", "watch", "ok"].indexOf(y.health) || x.name.localeCompare(y.name)),
        }),
      )
      .sort((a, b) => a.name.localeCompare(b.name)),
    terms: terms.get(r.id as string) ?? null,
    contracts: contracts.filter((c) => c.clientId === r.id),
  }));
}

function toTerms(r: Record<string, unknown>): ServiceTerms {
  return {
    clientId: r.client_id as string,
    contract: (r.contract ?? r.name) as string,
    startsOn: r.starts_on as string,
    endsOn: (r.ends_on as string | null) ?? null,
    renewal: (r.renewal as ServiceTerms["renewal"]) ?? "manual",
    supportHours: (r.support_hours as string | null) ?? null,
    slaMinutes: (r.sla_minutes as ServiceTerms["slaMinutes"]) ?? {},
  };
}
