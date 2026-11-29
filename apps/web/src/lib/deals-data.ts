import { createClient } from "@/lib/supabase/server";
import type { Deal, DealStage } from "./crm";

/** The workspace's deals (admins only, by RLS), newest first. */
export async function loadDeals(orgId: string): Promise<Deal[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("deals").select("*").eq("org_id", orgId).is("archived_at", null).order("created_at", { ascending: false }).limit(1000);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    clientId: r.client_id as string,
    contactId: (r.contact_id as string | null) ?? null,
    title: r.title as string,
    stage: r.stage as DealStage,
    valueCents: Number(r.value_cents ?? 0),
    billing: r.billing as Deal["billing"],
    probability: (r.probability as number | null) ?? null,
    owner: (r.owner as string | null) ?? null,
    expectedClose: (r.expected_close as string | null) ?? null,
    lostReason: (r.lost_reason as string | null) ?? null,
    notes: (r.notes as string) ?? "",
    stageChangedAt: r.stage_changed_at as string,
    closedAt: (r.closed_at as string | null) ?? null,
    createdAt: r.created_at as string,
  }));
}

/** The latest conversation logged with each client (for "nobody's talked to them"). */
export async function loadLastContact(orgId: string): Promise<Record<string, number>> {
  const supabase = await createClient();
  const { data } = await supabase.from("client_activities").select("client_id, happened_at").eq("org_id", orgId).order("happened_at", { ascending: false }).limit(3000);
  const out: Record<string, number> = {};
  for (const r of data ?? []) {
    const c = r.client_id as string;
    if (!(c in out)) out[c] = new Date(r.happened_at as string).getTime();
  }
  return out;
}
