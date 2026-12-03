import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { FieldBoard, type FieldSignoff } from "@/components/field/field-board";
import { TripsLive } from "@/components/trips/trip-list";
import { loadMileage, loadOpenTrips, thisMonth } from "@/lib/server/mileage";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Field jobs" };

/**
 * The field desk's dispatch board, on real data: field tickets by stage,
 * who's on the road (from their trips) and what each technician is on.
 * Tickets come live from the workspace layout; trips refresh over Realtime.
 * Read as the signed-in person: RLS decides whose trips show.
 */
async function Field() {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  const supabase = await createClient();
  const org = viewer.workspace.id;
  // Today in Johannesburg (no daylight saving: +02:00).
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(new Date());
  const [open, month, closed] = await Promise.all([
    loadOpenTrips(supabase, org),
    loadMileage(supabase, org, thisMonth()),
    supabase.from("tickets").select("id").eq("org_id", org).eq("desk", "field").eq("status", "done").gte("closed_at", `${today}T00:00:00+02:00`),
  ]);
  // How today's closed jobs were signed off (newest sign-off per ticket).
  const closedIds = (closed.data ?? []).map((r) => r.id as string);
  const { data: so } = closedIds.length
    ? await supabase.from("ticket_signoffs").select("ticket_id, signed_name, signature, rating, no_signature, signed_at").in("ticket_id", closedIds).order("signed_at", { ascending: false })
    : { data: [] };
  const signoffs: Record<string, FieldSignoff> = {};
  for (const r of so ?? []) signoffs[r.ticket_id as string] ??= { name: (r.signed_name as string | null) ?? null, signed: Boolean(r.signature), rating: (r.rating as number | null) ?? null, why: (r.no_signature as string | null) ?? null };
  return (
    <>
      <TripsLive orgId={org} />
      <FieldBoard
        me={viewer.id}
        isAdmin={viewer.role === "admin" && !viewer.support}
        readOnly={Boolean(viewer.support)}
        onRoad={open.map((t) => ({ id: t.id, person: t.personId, since: t.startedAt, purpose: t.purpose, client: t.client, ticket: t.ticket }))}
        kmMonth={Object.fromEntries((month?.people ?? []).map((p) => [p.id, p.km]))}
        closedToday={closedIds}
        signoffs={signoffs}
      />
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Field />
    </Suspense>
  );
}
