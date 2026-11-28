"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkArea } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { SUPPORT_COOKIE, SUPPORT_SEEN_COOKIE, supportCookieValue } from "@/lib/support-session";

/*
 * Entering and leaving a workspace as Snaglist support. Entering needs a
 * live grant from that workspace's admins, checked here and again on every
 * request after it (getViewer, the proxy and row-level security). The
 * cookie expires with the grant.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function enterSupportView(formData: FormData) {
  const gate = await checkArea("platform");
  if ("error" in gate) redirect("/dashboard");
  if (gate.viewer.workspace && !gate.viewer.support) redirect("/platform"); // members of a workspace don't switch into another

  const orgId = String(formData.get("orgId") ?? "");
  if (!UUID.test(orgId)) redirect("/platform");

  const supabase = await createClient();
  const now = new Date().toISOString();
  const [{ data: org }, { data: grant }] = await Promise.all([
    supabase.from("organizations").select("id, slug").eq("id", orgId).maybeSingle<{ id: string; slug: string }>(),
    supabase.from("support_grants").select("expires_at").eq("org_id", orgId).is("revoked_at", null).lte("starts_at", now).gt("expires_at", now).limit(1).maybeSingle<{ expires_at: string }>(),
  ]);
  if (!org || !grant) redirect("/platform");

  // Written to the workspace's own audit log; refused by the database without live access.
  const { error } = await supabase.rpc("log_support_view", { _org: org.id, _what: "Entered the workspace" });
  if (error) redirect("/platform");

  const jar = await cookies();
  const options = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", expires: new Date(grant.expires_at) };
  jar.set(SUPPORT_COOKIE, supportCookieValue(org.id, org.slug), options);
  jar.set(SUPPORT_SEEN_COOKIE, "/dashboard", options); // entering already logged the arrival
  redirect("/dashboard");
}

export async function leaveSupportView() {
  const jar = await cookies();
  jar.delete(SUPPORT_COOKIE);
  jar.delete(SUPPORT_SEEN_COOKIE);
  redirect("/platform");
}
