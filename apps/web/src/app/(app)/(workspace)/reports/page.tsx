import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ReportView } from "@/components/reports/report-view";
import { TripsLive } from "@/components/trips/trip-list";
import { isMonth, thisMonth } from "@/lib/server/mileage";
import { loadReport } from "@/lib/server/reports";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Reports" };

/** Admins (and support, read only) see the whole workspace; everyone else sees their own work. */
async function Report({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  const now = thisMonth();
  const { month: asked } = await searchParams;
  const month = isMonth(asked) && asked <= now ? asked : now;
  const r = await loadReport(await createClient(), viewer.workspace.id, month, { id: viewer.id, admin: viewer.role === "admin" });
  if (!r) redirect("/dashboard");
  return (
    <>
      <TripsLive orgId={r.org.id} />
      <ReportView r={r} thisMonth={now} canExport={!viewer.support} />
    </>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  return (
    <Suspense fallback={null}>
      <Report searchParams={searchParams} />
    </Suspense>
  );
}
