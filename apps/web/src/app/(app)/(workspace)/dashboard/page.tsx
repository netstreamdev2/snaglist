import type { Metadata } from "next";
import { Suspense } from "react";
import { loadMileage, thisMonth } from "@/lib/server/mileage";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { ActivityFeed, type FeedEvent } from "@/components/dashboard/activity-feed";
import { FieldToday } from "@/components/dashboard/field-today";
import { FlowChart } from "@/components/dashboard/flow-chart";
import { Greeting } from "@/components/dashboard/greeting";
import { Queue } from "@/components/dashboard/queue";
import { DeskSplit, KmBars } from "@/components/dashboard/side-charts";
import { SlaCountdown } from "@/components/dashboard/sla-countdown";
import { StatTiles } from "@/components/dashboard/stat-tiles";
import { TodayBrief, TodayDate, TodaySummary } from "@/components/dashboard/today";
import { DeniedNotice } from "@/components/shell/denied-notice";
import { MyFollowUps } from "@/components/clients/client-phase2";

export const metadata: Metadata = {
  title: "Overview",
};

/** Reads the session, so it streams in behind its own boundary. */
/** Client follow-ups you own (CRM), once the session is known. */
async function ViewerFollowUps() {
  const viewer = await getViewer();
  if (!viewer.workspace || viewer.support) return null;
  return <MyFollowUps orgId={viewer.workspace.id} />;
}

/** The last few changes to tickets, read as this person. */
async function LatestActivity() {
  const viewer = await getViewer();
  if (!viewer.workspace) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("ticket_events").select("id, kind, actor, at, detail, tickets(number, title)").eq("org_id", viewer.workspace.id).order("at", { ascending: false }).limit(8);
  const rows = (data ?? []) as unknown as { id: string | number; kind: string; actor: string | null; at: string; detail: Record<string, unknown> | null; tickets: { number: number; title: string } | null }[];
  const events: FeedEvent[] = rows.flatMap((e) => (e.tickets ? [{ id: String(e.id), kind: e.kind, actor: e.actor, at: e.at, number: e.tickets.number, title: e.tickets.title, detail: e.detail ?? {} }] : []));
  return <ActivityFeed events={events} index={7} />;
}

/** Kilometres this month: everyone's for admins, your own otherwise (row-level security). */
async function MonthKm() {
  const viewer = await getViewer();
  if (!viewer.workspace) return null;
  const m = await loadMileage(await createClient(), viewer.workspace.id, thisMonth());
  return <KmBars rows={(m?.people ?? []).map(({ id, name, km, trips }) => ({ id, name, km, trips }))} index={8} />;
}

async function ViewerGreeting() {
  const viewer = await getViewer();
  return <Greeting name={viewer.name.split(" ")[0] ?? viewer.name} />;
}

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-[1480px] space-y-6 lg:space-y-7">
      <DeniedNotice />
      <header className="rise grid gap-5 xl:grid-cols-[1fr_minmax(0,440px)] xl:items-end">
        <div>
          <TodayDate />
          <Suspense fallback={<Greeting />}>
            <ViewerGreeting />
          </Suspense>
          <TodaySummary />
        </div>

        <TodayBrief />
      </header>

      <Suspense fallback={null}>
        <ViewerFollowUps />
      </Suspense>

      {/* 1. The SLA closest to breaking, counting down live */}
      <SlaCountdown index={1} />

      {/* 2. The breakdown */}
      <StatTiles />

      {/* 3. Your tickets, as a list */}
      <Queue index={5} />

      {/* 4. Everything else */}
      <div className="grid grid-cols-1 gap-6 lg:gap-7 xl:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:space-y-7 xl:col-span-8">
          <FlowChart index={6} />
          <Suspense fallback={null}>
            <LatestActivity />
          </Suspense>
        </div>
        <div className="min-w-0 space-y-6 lg:space-y-7 xl:col-span-4">
          <DeskSplit index={6} />
          <FieldToday index={7} />
          <Suspense fallback={null}>
            <MonthKm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
