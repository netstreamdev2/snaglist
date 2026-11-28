"use server";

import { checkArea } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { DURATIONS, durationLabel, type Duration } from "@/lib/support";

/*
 * Support access. Only a workspace's own admins can grant or end it: the
 * server checks here, and the database refuses anyone else (including
 * platform super admins) on its own. Grants and endings are audit-logged
 * by the database.
 */

export type SupportResult = { ok: true; message: string } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ownWorkspace(orgId: unknown) {
  const gate = await checkArea("administration");
  if ("error" in gate) return gate;
  if (typeof orgId !== "string" || !UUID.test(orgId) || gate.viewer.workspace?.id !== orgId || gate.viewer.role !== "admin") {
    return { error: "Only this workspace's admins can manage support access." };
  }
  return gate;
}

export async function grantSupportAccess(input: { orgId: string; hours: number; reason: string; includeChat: boolean }): Promise<SupportResult> {
  const gate = await ownWorkspace(input?.orgId);
  if ("error" in gate) return { ok: false, error: gate.error };
  if (!DURATIONS.includes(input.hours as Duration)) return { ok: false, error: "Choose how long support can look." };
  const reason = typeof input.reason === "string" ? input.reason.trim().replace(/\s+/g, " ") : "";
  if (reason.length < 3 || reason.length > 200) return { ok: false, error: "Say briefly what support should help with (3 to 200 characters)." };

  const supabase = await createClient();
  const { error } = await supabase.from("support_grants").insert({
    org_id: input.orgId,
    reason,
    include_chat: input.includeChat === true,
    expires_at: new Date(Date.now() + input.hours * 3600e3).toISOString(),
    granted_by: gate.viewer.id,
  });
  if (error) return { ok: false, error: error.code === "42501" ? "You don't have access to do that." : "That didn't save. Try again." };
  return { ok: true, message: `Snaglist support can look for the next ${durationLabel(input.hours)}.` };
}

export async function endSupportAccess(input: { orgId: string }): Promise<SupportResult> {
  const gate = await ownWorkspace(input?.orgId);
  if ("error" in gate) return { ok: false, error: gate.error };
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("support_grants")
    .update({ revoked_at: new Date().toISOString(), revoked_by: gate.viewer.id }, { count: "exact" })
    .eq("org_id", input.orgId)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString());
  if (error) return { ok: false, error: "That didn't save. Try again." };
  return count ? { ok: true, message: "Support access ended. Snaglist can't see inside your workspace any more." } : { ok: false, error: "There was no live support access to end." };
}

/* ── The request flow ───────────────────────────────────────── */

const cleanReason = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

function requestError(err: { code?: string; message?: string }): string {
  if (err.code === "23505") return "There's already a request waiting for that workspace's admins.";
  if (err.message?.includes("already open")) return "Support access is already open for that workspace.";
  if (err.message?.includes("no longer open")) return "That request has already been answered or withdrawn.";
  if (err.message?.includes("up to what support asked")) return "You can approve for less time than support asked, not more.";
  if (err.code === "42501") return "You don't have access to do that.";
  return "That didn't save. Try again.";
}

/** Snaglist support asks a workspace's admins for access. Opens nothing by itself. */
export async function requestSupportAccess(input: { orgId: string; hours: number; reason: string; includeChat: boolean }): Promise<SupportResult> {
  const gate = await checkArea("platform");
  if ("error" in gate) return { ok: false, error: gate.error };
  if (typeof input?.orgId !== "string" || !UUID.test(input.orgId)) return { ok: false, error: "Unknown workspace." };
  if (!DURATIONS.includes(input.hours as Duration)) return { ok: false, error: "Choose how long you need." };
  const reason = cleanReason(input.reason);
  if (reason.length < 3 || reason.length > 200) return { ok: false, error: "Say briefly why you need to look (3 to 200 characters)." };

  const supabase = await createClient();
  const { error } = await supabase.from("support_requests").insert({ org_id: input.orgId, reason, hours: input.hours, include_chat: input.includeChat === true });
  if (error) return { ok: false, error: requestError(error) };
  return { ok: true, message: "Request sent. Their admins see it straight away." };
}

export async function withdrawSupportRequest(input: { requestId: string }): Promise<SupportResult> {
  const gate = await checkArea("platform");
  if ("error" in gate) return { ok: false, error: gate.error };
  if (typeof input?.requestId !== "string" || !UUID.test(input.requestId)) return { ok: false, error: "Unknown request." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_support_request", { _request: input.requestId });
  if (error) return { ok: false, error: requestError(error) };
  return { ok: true, message: "Request withdrawn." };
}

/** A workspace admin answers. Approving can shorten the time or leave chat out, never widen it (the database checks too). */
export async function answerSupportRequest(input: { orgId: string; requestId: string; approve: boolean; hours?: number; includeChat?: boolean }): Promise<SupportResult> {
  const gate = await ownWorkspace(input?.orgId);
  if ("error" in gate) return { ok: false, error: gate.error };
  if (typeof input.requestId !== "string" || !UUID.test(input.requestId)) return { ok: false, error: "Unknown request." };
  const approve = input.approve === true;
  if (approve && !DURATIONS.includes(input.hours as Duration)) return { ok: false, error: "Choose how long support can look." };

  const supabase = await createClient();
  const { error } = await supabase.rpc(
    "answer_support_request",
    approve ? { _request: input.requestId, _approve: true, _hours: input.hours, _include_chat: input.includeChat === true } : { _request: input.requestId, _approve: false },
  );
  if (error) return { ok: false, error: requestError(error) };
  return approve
    ? { ok: true, message: `Approved. Snaglist support can look for the next ${durationLabel(input.hours as number)}.` }
    : { ok: true, message: "Declined. Support can't see inside your workspace." };
}
