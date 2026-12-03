import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SupportDesk, type DeskLink, type DeskThread } from "@/components/support/support-desk";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Support" };

/**
 * The support desk, on real data. Tickets come live from the workspace
 * layout (which refreshes this page on every ticket event, including a
 * customer writing through their link); here we add which calls have a live
 * customer link and the latest message in each customer thread. Read as the
 * signed-in person, so RLS decides.
 */
async function Support() {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  const supabase = await createClient();
  const org = viewer.workspace.id;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg" }).format(new Date());
  const [closed, links, messages] = await Promise.all([
    supabase.from("tickets").select("id").eq("org_id", org).eq("desk", "support").eq("status", "done").gte("closed_at", `${today}T00:00:00+02:00`),
    supabase.from("ticket_links").select("ticket_id, opened_count, last_opened_at").eq("org_id", org).is("revoked_at", null),
    supabase.from("ticket_messages").select("ticket_id, from_customer, name, body, at").eq("org_id", org).order("at", { ascending: false }).limit(500),
  ]);
  const linkMap: Record<string, DeskLink> = {};
  for (const l of links.data ?? []) linkMap[l.ticket_id as string] = { opened: (l.opened_count as number) ?? 0, last: (l.last_opened_at as string | null) ?? null };
  const threads: Record<string, DeskThread> = {};
  for (const m of messages.data ?? []) threads[m.ticket_id as string] ??= { fromCustomer: Boolean(m.from_customer), name: m.name as string, body: String(m.body).slice(0, 160), at: m.at as string };

  return <SupportDesk me={viewer.id} readOnly={Boolean(viewer.support)} closedToday={(closed.data ?? []).map((r) => r.id as string)} links={linkMap} threads={threads} />;
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Support />
    </Suspense>
  );
}
