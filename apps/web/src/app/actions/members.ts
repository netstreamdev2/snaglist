"use server";

import { checkArea } from "@/lib/access";
import { roleLabels, type Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import type { Viewer } from "@/lib/viewer";

/*
 * Member management. Three layers of protection, on purpose:
 *  1. checkArea: only a workspace's own Admins get past the door.
 *  2. Each input is validated here, and the workspace must be the admin's own.
 *  3. Writes run as the signed-in person, so row-level security, the column
 *     grants, the title list and the "keep an admin" trigger all apply again.
 * Every change is written to the audit log by the database itself.
 */

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isRole = (v: unknown): v is Role => v === "admin" || v === "operations" || v === "user";

function friendly(err: { code?: string; message?: string }): string {
  if (err.message?.includes("at least one admin")) return "A workspace needs at least one admin. Make someone else an admin first.";
  if (err.code === "23505") return "There's already an open invitation for that email, or that title already exists.";
  if (err.code === "23503") return "Pick a title from the list.";
  if (err.code === "23514") return "That value isn't allowed.";
  if (err.code === "42501") return "You don't have access to do that.";
  return "That didn't save. Try again.";
}

async function gate(orgId: unknown): Promise<{ viewer: Viewer; orgId: string } | { error: string }> {
  const result = await checkArea("administration");
  if ("error" in result) return result;
  if (typeof orgId !== "string" || !UUID.test(orgId)) return { error: "Unknown workspace." };
  // Admins act only on their own workspace. Platform super admins get no override here.
  if (result.viewer.workspace?.id !== orgId) return { error: "You don't have access to that workspace." };
  return { viewer: result.viewer, orgId };
}

function cleanTitle(v: unknown) {
  const t = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  return t.length >= 2 && t.length <= 60 ? t : null;
}

export async function inviteMember(input: { orgId: string; email: string; role: string; title: string }): Promise<ActionResult> {
  const g = await gate(input?.orgId);
  if ("error" in g) return { ok: false, error: g.error };
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, error: "Enter a valid work email." };
  if (!isRole(input.role)) return { ok: false, error: "Choose Admin, Operations or User." };
  const title = cleanTitle(input.title);
  if (!title) return { ok: false, error: "Choose a title." };

  const supabase = await createClient();
  const { error } = await supabase.from("invitations").insert({ org_id: g.orgId, email, role: input.role, title, invited_by: g.viewer.id });
  if (error) return { ok: false, error: friendly(error) };
  return { ok: true, message: `Invited ${email} as ${roleLabels[input.role]} · ${title}. They join automatically once their account is confirmed.` };
}

export async function withdrawInvitation(input: { orgId: string; id: string }): Promise<ActionResult> {
  const g = await gate(input?.orgId);
  if ("error" in g) return { ok: false, error: g.error };
  if (typeof input.id !== "string" || !UUID.test(input.id)) return { ok: false, error: "Unknown invitation." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("invitations").delete({ count: "exact" }).eq("id", input.id).eq("org_id", g.orgId).is("accepted_at", null);
  if (error) return { ok: false, error: friendly(error) };
  return count ? { ok: true, message: "Invitation withdrawn." } : { ok: false, error: "That invitation is already gone." };
}

export async function setMemberRole(input: { orgId: string; userId: string; role: string }): Promise<ActionResult> {
  const g = await gate(input?.orgId);
  if ("error" in g) return { ok: false, error: g.error };
  if (typeof input.userId !== "string" || !UUID.test(input.userId)) return { ok: false, error: "Unknown person." };
  if (!isRole(input.role)) return { ok: false, error: "Choose Admin, Operations or User." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("memberships").update({ role: input.role }, { count: "exact" }).eq("org_id", g.orgId).eq("user_id", input.userId);
  if (error) return { ok: false, error: friendly(error) };
  return count ? { ok: true, message: `Role changed to ${roleLabels[input.role]}.` } : { ok: false, error: "You don't have access to do that." };
}

export async function setMemberTitle(input: { orgId: string; userId: string; title: string }): Promise<ActionResult> {
  const g = await gate(input?.orgId);
  if ("error" in g) return { ok: false, error: g.error };
  if (typeof input.userId !== "string" || !UUID.test(input.userId)) return { ok: false, error: "Unknown person." };
  const title = cleanTitle(input.title);
  if (!title) return { ok: false, error: "Choose a title." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("memberships").update({ title }, { count: "exact" }).eq("org_id", g.orgId).eq("user_id", input.userId);
  if (error) return { ok: false, error: friendly(error) };
  return count ? { ok: true, message: `Title changed to ${title}.` } : { ok: false, error: "You don't have access to do that." };
}

export async function addJobTitle(input: { orgId: string; name: string }): Promise<ActionResult> {
  const g = await gate(input?.orgId);
  if ("error" in g) return { ok: false, error: g.error };
  const name = cleanTitle(input.name);
  if (!name) return { ok: false, error: "A title is 2 to 60 characters." };
  const supabase = await createClient();
  const { error } = await supabase.from("job_titles").insert({ org_id: g.orgId, name });
  if (error) return { ok: false, error: friendly(error) };
  return { ok: true, message: `Added the title “${name}”.` };
}

/** Marks a job title as management (or not). A label for People → Management & Admins; it grants nothing. */
export async function setTitleManagement(input: { orgId: string; name: string; management: boolean }): Promise<ActionResult> {
  const g = await gate(input?.orgId);
  if ("error" in g) return { ok: false, error: g.error };
  const name = cleanTitle(input.name);
  if (!name) return { ok: false, error: "Unknown title." };
  const management = input.management === true;
  const supabase = await createClient();
  const { error, count } = await supabase.from("job_titles").update({ is_management: management }, { count: "exact" }).eq("org_id", g.orgId).eq("name", name);
  if (error) return { ok: false, error: friendly(error) };
  return count ? { ok: true, message: management ? `“${name}” now counts as management.` : `“${name}” no longer counts as management.` } : { ok: false, error: "That title doesn't exist." };
}
