import { supabase } from "./supabase";

/**
 * The sales pipeline on the phone (CRM phase 3): admins only, by RLS
 * (deals are commercial, like contract values). The same table and rules
 * as the console: losing a deal needs a reason; winning one makes a
 * prospect a client.
 */

export type DealStage = "lead" | "qualified" | "quote" | "negotiation" | "won" | "lost";
export const OPEN_STAGES: DealStage[] = ["lead", "qualified", "quote", "negotiation"];
export const DEAL_STAGE: Record<DealStage, { label: string; chance: number; tone: string }> = {
  lead: { label: "Lead", chance: 10, tone: "#9c8661" },
  qualified: { label: "Qualified", chance: 25, tone: "#5e8e7e" },
  quote: { label: "Quote sent", chance: 50, tone: "#3b6f61" },
  negotiation: { label: "Negotiating", chance: 75, tone: "#1a4f43" },
  won: { label: "Won", chance: 100, tone: "#1f7a4d" },
  lost: { label: "Lost", chance: 0, tone: "#b3261e" },
};

export type Deal = {
  id: string;
  clientId: string;
  clientName: string;
  title: string;
  stage: DealStage;
  valueCents: number;
  billing: "monthly" | "annual" | "once";
  probability: number | null;
  owner: string | null;
  expectedClose: string | null;
  lostReason: string | null;
  closedAt: string | null;
};

export const chanceOf = (d: Deal) => d.probability ?? DEAL_STAGE[d.stage].chance;
export const yearValue = (d: Deal) => (d.billing === "monthly" ? d.valueCents * 12 : d.valueCents);
export const rand = (cents: number, compact = false) => {
  const r = cents / 100;
  if (compact && r >= 1_000_000) return `R ${(r / 1_000_000).toFixed(1)}m`;
  if (compact && r >= 10_000) return `R ${Math.round(r / 1000)}k`;
  return "R " + String(Math.round(r)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
};

export async function loadDeals(orgId: string): Promise<Deal[]> {
  const { data } = await supabase.from("deals").select("*, clients(name)").eq("org_id", orgId).is("archived_at", null).order("created_at", { ascending: false }).limit(500);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    clientId: r.client_id as string,
    clientName: ((r.clients as { name?: string } | null)?.name ?? "A client") as string,
    title: r.title as string,
    stage: r.stage as DealStage,
    valueCents: Number(r.value_cents ?? 0),
    billing: r.billing as Deal["billing"],
    probability: (r.probability as number | null) ?? null,
    owner: (r.owner as string | null) ?? null,
    expectedClose: (r.expected_close as string | null) ?? null,
    lostReason: (r.lost_reason as string | null) ?? null,
    closedAt: (r.closed_at as string | null) ?? null,
  }));
}

export async function moveDeal(id: string, stage: DealStage, lostReason?: string): Promise<string | null> {
  if (stage === "lost" && !lostReason?.trim()) return "Say why it was lost.";
  const { data, error } = await supabase
    .from("deals")
    .update({ stage, lost_reason: stage === "lost" ? lostReason!.trim().slice(0, 500) : null })
    .eq("id", id)
    .select("id");
  return error || !data?.length ? "Only admins work the pipeline." : null;
}
