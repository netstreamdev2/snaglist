import { createClient } from "@/lib/supabase/server";
import type { SupportGrant, SupportRequest } from "@/lib/support";

const fmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });

type Row = { id: string; org_id: string; granted_by: string | null; reason: string; include_chat: boolean; starts_at: string; expires_at: string; revoked_at: string | null; revoked_by: string | null };

/**
 * Support grants for one or more workspaces, newest first, read through
 * row-level security as the signed-in person (admins see their own
 * workspace's; platform super admins see every workspace's status).
 * Only call after the session has been read (the page is dynamic).
 */
export async function loadGrants(orgIds: string[], limit = 20): Promise<Record<string, SupportGrant[]>> {
  if (!orgIds.length) return {};
  const supabase = await createClient();
  const { data } = await supabase
    .from("support_grants")
    .select("id, org_id, granted_by, reason, include_chat, starts_at, expires_at, revoked_at, revoked_by")
    .in("org_id", orgIds)
    .order("starts_at", { ascending: false })
    .limit(limit * orgIds.length);
  const rows = (data ?? []) as Row[];

  const people = [...new Set(rows.flatMap((r) => [r.granted_by, r.revoked_by]).filter((x): x is string => Boolean(x)))];
  const { data: profiles } = people.length ? await supabase.from("profiles").select("id, full_name").in("id", people) : { data: [] };
  const nameOf = (id: string | null): string | null => (id ? (profiles?.find((p) => p.id === id)?.full_name || "An admin") : null);
  const now = Date.now();

  const out: Record<string, SupportGrant[]> = {};
  for (const r of rows) {
    const state: SupportGrant["state"] = r.revoked_at ? "ended" : new Date(r.expires_at).getTime() <= now ? "expired" : "live";
    (out[r.org_id] ??= []).push({
      id: r.id,
      grantedBy: nameOf(r.granted_by) ?? "An admin",
      reason: r.reason,
      includeChat: r.include_chat,
      startsAt: fmt.format(new Date(r.starts_at)),
      expiresAt: fmt.format(new Date(r.expires_at)),
      startsIso: r.starts_at,
      expiresIso: r.expires_at,
      endedBy: nameOf(r.revoked_by),
      endedAt: r.revoked_at ? fmt.format(new Date(r.revoked_at)) : null,
      state,
    });
  }
  return out;
}

export const liveGrant = (grants: SupportGrant[] | undefined) => grants?.find((g) => g.state === "live") ?? null;

type RequestRow = { id: string; org_id: string; requester_name: string; reason: string; hours: number; include_chat: boolean; created_at: string; expires_at: string; decided_at: string | null; status: SupportRequest["status"] };

/**
 * Support requests for one or more workspaces, newest first, read through
 * row-level security (a workspace's admins see theirs; platform admins see
 * every workspace's). An open request past its date counts as expired.
 */
export async function loadRequests(orgIds: string[], limit = 5): Promise<Record<string, SupportRequest[]>> {
  if (!orgIds.length) return {};
  const supabase = await createClient();
  const { data } = await supabase
    .from("support_requests")
    .select("id, org_id, requester_name, reason, hours, include_chat, created_at, expires_at, decided_at, status")
    .in("org_id", orgIds)
    .order("created_at", { ascending: false })
    .limit(limit * orgIds.length);
  const now = Date.now();
  const out: Record<string, SupportRequest[]> = {};
  for (const r of (data ?? []) as RequestRow[]) {
    (out[r.org_id] ??= []).push({
      id: r.id,
      requesterName: r.requester_name,
      reason: r.reason,
      hours: r.hours,
      includeChat: r.include_chat,
      createdAt: fmt.format(new Date(r.created_at)),
      createdIso: r.created_at,
      decidedAt: r.decided_at ? fmt.format(new Date(r.decided_at)) : null,
      status: r.status === "open" && new Date(r.expires_at).getTime() <= now ? "expired" : r.status,
    });
  }
  return out;
}

export const openRequest = (requests: SupportRequest[] | undefined) => requests?.find((r) => r.status === "open") ?? null;
