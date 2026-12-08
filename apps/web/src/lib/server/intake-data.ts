import "server-only";
import { redirect } from "next/navigation";
import { loadClients } from "@/lib/clients-data";
import { createClient } from "@/lib/supabase/server";
import type { Desk, Level } from "@/lib/ticket-intake";
import { getViewer } from "@/lib/viewer";
import { deskOn } from "@/lib/modules";

/**
 * What logging a ticket needs, read as the signed-in person (RLS): the
 * workspace's categories and SLA times, its clients with their sites,
 * contacts and equipment, and where to start (?client=, ?desk=). Shared by
 * the /tickets/new page and the stage that opens over another page.
 * Everyone in a workspace logs tickets; support sessions can't.
 */
export async function loadIntake(searchParams: Promise<{ client?: string; desk?: string }>) {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  if (viewer.support) redirect("/tickets");
  const orgId = viewer.workspace.id;
  const supabase = await createClient();
  const [{ client, desk }, clients, cats, sla, admins] = await Promise.all([
    searchParams,
    loadClients(orgId),
    supabase.from("ticket_categories").select("name").eq("org_id", orgId).order("name"),
    supabase.from("sla_policies").select("priority, minutes").eq("org_id", orgId),
    supabase.from("memberships").select("user_id").eq("org_id", orgId).eq("role", "admin"),
  ]);
  // Desks the workspace uses (Settings → Features); Support is always there.
  const desks = (["support", "field", "dev"] as Desk[]).filter((d) => deskOn(d, viewer.modules));
  return {
    me: viewer.id,
    desks,
    orgId,
    isAdmin: viewer.role === "admin",
    /** Admin ids: a private ticket that no admin can open can't be assigned. */
    admins: (admins.data ?? []).map((m) => m.user_id as string),
    categories: (cats.data ?? []).map((c) => c.name as string),
    sla: Object.fromEntries((sla.data ?? []).map((r) => [r.priority as Level, r.minutes as number])) as Partial<Record<Level, number>>,
    clients,
    startClient: typeof client === "string" ? client : undefined,
    startDesk: desks.includes(desk as Desk) ? (desk as Desk) : undefined,
  };
}
