import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { IconArrowRight } from "@/components/icons";
import { NewTicketForm } from "@/components/tickets/new-ticket-form";
import type { Level } from "@/lib/mock-data";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { loadClients } from "@/lib/clients-data";

export const metadata: Metadata = { title: "Log a ticket" };

/** Everyone logs tickets. The workspace's categories and SLA times come from the database (as the signed-in person). */
async function NewTicket({ searchParams }: { searchParams: Promise<{ client?: string; desk?: string }> }) {
  const viewer = await getViewer();
  if (!viewer.workspace) redirect("/platform");
  if (viewer.support) redirect("/tickets");
  const supabase = await createClient();
  const [{ client: startClient, desk: startDesk }, records] = await Promise.all([searchParams, loadClients(viewer.workspace.id)]);
  const [cats, sla] = await Promise.all([
    supabase.from("ticket_categories").select("name").eq("org_id", viewer.workspace.id).order("name"),
    supabase.from("sla_policies").select("priority, minutes").eq("org_id", viewer.workspace.id),
  ]);
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-8 px-1 pt-2">
      <header className="rise">
        <Link href="/tickets" className="inline-flex items-center gap-2 text-[13px] font-semibold text-ink-3 hover:text-forest-700">
          <IconArrowRight size={15} className="rotate-180" />
          All tickets
        </Link>
        <h1 className="font-display mt-3 text-[44px] leading-none tracking-[-0.02em] text-ink">
          Log a <em className="text-forest-700">ticket</em>
        </h1>
        <p className="mt-3 max-w-xl text-[14.5px] text-ink-2">The moment you log it, the SLA clock starts and the right people hear about it on their phones and here.</p>
      </header>
      <NewTicketForm
        me={viewer.id}
        orgId={viewer.workspace.id}
        isAdmin={viewer.role === "admin"}
        categories={(cats.data ?? []).map((c) => c.name as string)}
        sla={Object.fromEntries((sla.data ?? []).map((r) => [r.priority as Level, r.minutes as number]))}
        clients={records}
        startClient={typeof startClient === "string" ? startClient : undefined}
        startDesk={startDesk === "support" || startDesk === "field" || startDesk === "dev" ? startDesk : undefined}
      />
    </div>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ client?: string; desk?: string }> }) {
  return (
    <Suspense fallback={null}>
      <NewTicket searchParams={searchParams} />
    </Suspense>
  );
}
