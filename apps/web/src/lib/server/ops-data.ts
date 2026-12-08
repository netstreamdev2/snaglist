import "server-only";
import { createClient } from "@/lib/supabase/server";
import { loadOps, type OpsData } from "@/lib/ops";

export type OpsPlace = { id: string; name: string; clientId?: string };
export type OpsPageData = OpsData & { clients: OpsPlace[]; sites: OpsPlace[] };

/** Operations' pages: suppliers, deliveries, stock, and clients/sites to link a delivery to. Read as the person (RLS). */
export async function loadOpsPage(orgId: string): Promise<OpsPageData> {
  const sb = await createClient();
  const [ops, c, s] = await Promise.all([
    loadOps(sb, orgId),
    sb.from("clients").select("id, name").eq("org_id", orgId).is("archived_at", null).order("name"),
    sb.from("client_sites").select("id, name, client_id").eq("org_id", orgId).order("name"),
  ]);
  return {
    ...ops,
    clients: (c.data ?? []).map((r) => ({ id: String(r.id), name: String(r.name) })),
    sites: (s.data ?? []).map((r) => ({ id: String(r.id), name: String(r.name), clientId: String(r.client_id) })),
  };
}
