"use server";

import { revalidatePath } from "next/cache";
import { checkArea } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";

/*
 * The sales pipeline (CRM phase 3). Commercial, so admins only: checkArea
 * refuses everyone else (and support sessions), and RLS refuses again.
 * A deal for a company that isn't a client yet makes it a prospect first.
 */

export type DealResult = { ok: true; id: string } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGES = ["lead", "qualified", "quote", "negotiation", "won", "lost"] as const;
const id = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

function said(error: { code?: string; message?: string } | null, fallback: string) {
  const m = error?.message ?? "";
  if (/owner|contact|lost/i.test(m) && !/violates/i.test(m)) return m;
  if (error?.code === "23505") return "There's already a client with that name.";
  if (error?.code === "42501") return "Only admins work the pipeline.";
  return fallback;
}

export async function saveDeal(input: Record<string, unknown>): Promise<DealResult> {
  const gate = await checkArea("management");
  if ("error" in gate) return { ok: false, error: gate.error };
  const orgId = gate.viewer.workspace!.id;
  const editing = id(input.id);
  const title = line(input.title, 140);
  if (title.length < 2) return { ok: false, error: "Say what you're selling, e.g. Guest Wi-Fi for the lobby." };
  const stage = STAGES.find((s) => s === input.stage) ?? "lead";
  const rawValue = typeof input.value === "string" ? input.value.replace(/[\s,R]/g, "") : "";
  const value = rawValue ? Number(rawValue) : 0;
  if (!Number.isFinite(value) || value < 0 || value > 1e9) return { ok: false, error: "Check the value." };
  const prob = input.probability === "" || input.probability == null ? null : Number(input.probability);
  if (prob !== null && (!Number.isInteger(prob) || prob < 0 || prob > 100)) return { ok: false, error: "The chance is a whole number from 0 to 100." };
  const expected = typeof input.expectedClose === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.expectedClose) ? input.expectedClose : null;
  const lostReason = line(input.lostReason, 500);
  if (stage === "lost" && !lostReason) return { ok: false, error: "Say why it was lost." };

  const supabase = await createClient();
  let clientId = id(input.clientId);
  const newClient = line(input.newClient, 120);
  if (!editing && !clientId) {
    if (newClient.length < 2) return { ok: false, error: "Choose the client, or name the new company." };
    const made = await supabase.from("clients").insert({ org_id: orgId, name: newClient, status: "prospect" }).select("id").single();
    if (made.error || !made.data) return { ok: false, error: said(made.error, "That company couldn't be added.") };
    clientId = made.data.id as string;
  }
  const row = {
    title,
    stage,
    value_cents: Math.round(value * 100),
    billing: (["monthly", "annual", "once"] as const).find((b) => b === input.billing) ?? "once",
    probability: prob,
    owner: id(input.owner),
    expected_close: expected,
    lost_reason: stage === "lost" ? lostReason : null,
    contact_id: id(input.contactId),
    notes: typeof input.notes === "string" ? input.notes.trim().slice(0, 4000) : "",
  };
  const { data, error } = editing
    ? await supabase.from("deals").update(row).eq("id", editing).select("id")
    : await supabase.from("deals").insert({ org_id: orgId, client_id: clientId, ...row }).select("id");
  if (error || !data?.length) return { ok: false, error: said(error, "That deal didn't save. Try again.") };
  revalidatePath("/pipeline");
  revalidatePath("/customers");
  return { ok: true, id: data[0]!.id as string };
}

/** Move a deal to another stage (drag, arrows). Losing needs a reason. */
export async function moveDeal(input: { id: unknown; stage: unknown; lostReason?: unknown }): Promise<DealResult> {
  const gate = await checkArea("management");
  if ("error" in gate) return { ok: false, error: gate.error };
  const target = id(input.id);
  const stage = STAGES.find((s) => s === input.stage);
  if (!target || !stage) return { ok: false, error: "That move isn't valid." };
  const lostReason = line(input.lostReason, 500);
  if (stage === "lost" && !lostReason) return { ok: false, error: "Say why it was lost." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("deals").update({ stage, lost_reason: stage === "lost" ? lostReason : null }).eq("id", target).select("id");
  if (error || !data?.length) return { ok: false, error: said(error, "That move didn't save. Try again.") };
  revalidatePath("/pipeline");
  revalidatePath("/customers");
  return { ok: true, id: target };
}

export async function archiveDeal(input: { id: unknown }): Promise<DealResult> {
  const gate = await checkArea("management");
  if ("error" in gate) return { ok: false, error: gate.error };
  const target = id(input.id);
  if (!target) return { ok: false, error: "That deal isn't valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("deals").update({ archived_at: new Date().toISOString() }).eq("id", target).select("id");
  if (error || !data?.length) return { ok: false, error: said(error, "That didn't save.") };
  revalidatePath("/pipeline");
  return { ok: true, id: target };
}
