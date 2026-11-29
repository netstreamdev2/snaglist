import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientsBook } from "@/components/clients/clients-book";
import { loadClients } from "@/lib/clients-data";
import { getViewer } from "@/lib/viewer";
import { createClient } from "@/lib/supabase/server";
import type { Level } from "@/lib/mock-data";

export const metadata: Metadata = { title: "Clients" };

/** Reads the session and the database, so it streams in behind <Suspense> (Cache Components). */
async function ClientsPage() {
  const viewer = await getViewer();
  const orgId = viewer.workspace!.id;
  const isAdmin = viewer.role === "admin" && !viewer.support;
  const supabase = await createClient();
  const [records, sla] = await Promise.all([loadClients(orgId, { archived: isAdmin, admin: isAdmin }), supabase.from("sla_policies").select("priority, minutes").eq("org_id", orgId)]);
  const workspaceSla = Object.fromEntries((sla.data ?? []).map((r) => [r.priority as Level, r.minutes as number])) as Partial<Record<Level, number>>;
  return <ClientsBook records={records} isAdmin={isAdmin} readOnly={Boolean(viewer.support)} orgId={orgId} workspaceSla={workspaceSla} />;
}

export default function Page() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1480px] space-y-6"><div className="h-[120px]" /><div className="paper-edge h-[96px] motion-safe:animate-pulse bg-paper/60" /></div>}>
      <ClientsPage />
    </Suspense>
  );
}
