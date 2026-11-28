import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Administration, type AdminData } from "@/components/org/administration";
import { requireArea } from "@/lib/access";
import type { Role } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";
import { loadGrants, loadRequests, openRequest } from "@/lib/support-server";

export const metadata: Metadata = { title: "Administration" };

// The role check runs before anything renders, so a refusal is a real redirect, not a streamed one.
export const instant = false;

const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });

/** Everything is read as the signed-in admin, so row-level security decides what comes back. */
async function AdminForViewer() {
  const viewer = await requireArea("administration");
  const orgId = viewer.workspace?.id;
  if (!orgId) redirect("/platform");

  const supabase = await createClient();
  const [members, invites, titles, events] = await Promise.all([
    supabase.from("memberships").select("user_id, role, title, created_at").eq("org_id", orgId).order("created_at"),
    supabase.from("invitations").select("id, email, role, title, invited_by, created_at, expires_at").eq("org_id", orgId).is("accepted_at", null).order("created_at", { ascending: false }),
    supabase.from("job_titles").select("name, is_management").eq("org_id", orgId).order("name"),
    supabase.from("audit_events").select("id, actor, action, subject_user, subject_email, detail, at").eq("org_id", orgId).order("at", { ascending: false }).limit(40),
  ]);

  const ids = new Set<string>();
  for (const m of members.data ?? []) ids.add(m.user_id);
  for (const i of invites.data ?? []) if (i.invited_by) ids.add(i.invited_by);
  for (const e of events.data ?? []) {
    if (e.actor) ids.add(e.actor);
    if (e.subject_user) ids.add(e.subject_user);
  }
  const [grantsByOrg, requestsByOrg] = await Promise.all([loadGrants([orgId]), loadRequests([orgId], 1)]);
  const { data: profiles } = ids.size ? await supabase.from("profiles").select("id, full_name").in("id", [...ids]) : { data: [] };
  const nameOf = (id: string | null) => (id ? (profiles?.find((p) => p.id === id)?.full_name ?? "A former member") : "Setup");

  const data: AdminData = {
    orgId,
    orgName: viewer.workspace?.name ?? "",
    meId: viewer.id,
    members: (members.data ?? []).map((m) => ({ userId: m.user_id, name: nameOf(m.user_id), role: m.role as Role, title: m.title, joined: when.format(new Date(m.created_at)) })),
    invitations: (invites.data ?? []).map((i) => ({ id: i.id, email: i.email, role: i.role as Role, title: i.title, invitedBy: nameOf(i.invited_by), sent: when.format(new Date(i.created_at)), expires: when.format(new Date(i.expires_at)) })),
    titles: (titles.data ?? []).map((t) => t.name),
    titleList: (titles.data ?? []).map((t) => ({ name: t.name, management: Boolean(t.is_management) })),
    support: {
      grants: grantsByOrg[orgId] ?? [],
      request: openRequest(requestsByOrg[orgId]),
      visits: (events.data ?? [])
        .filter((e) => e.action === "support.viewed")
        .slice(0, 12)
        .map((e) => ({ who: String((e.detail as Record<string, string> | null)?.by ?? "Snaglist support"), what: String((e.detail as Record<string, string> | null)?.what ?? "the workspace"), at: when.format(new Date(e.at)) })),
    },
    events: (events.data ?? []).map((e) => ({
      id: String(e.id),
      actor: ["support.viewed", "support.requested", "support.withdrawn"].includes(e.action) ? String((e.detail as Record<string, string> | null)?.by ?? "Snaglist support") : nameOf(e.actor),
      action: e.action,
      subject: e.subject_user ? nameOf(e.subject_user) : (e.subject_email ?? ""),
      detail: (e.detail ?? {}) as Record<string, string>,
      at: when.format(new Date(e.at)),
    })),
  };
  return <Administration data={data} readOnly={Boolean(viewer.support)} />;
}

export default async function Page() {
  const viewer = await requireArea("administration");
  // Platform super admins without a workspace of their own manage workspaces from Organisations.
  if (!viewer.workspace) redirect("/platform");
  return (
    <Suspense fallback={null}>
      <AdminForViewer />
    </Suspense>
  );
}
