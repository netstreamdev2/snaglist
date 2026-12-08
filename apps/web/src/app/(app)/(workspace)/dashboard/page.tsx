import type { Metadata } from "next";
import { Suspense } from "react";
import { loadMileage, thisMonth } from "@/lib/server/mileage";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { ActivityFeed, type FeedEvent } from "@/components/dashboard/activity-feed";
import { DueToday } from "@/components/dashboard/due-today";
import { FieldToday } from "@/components/dashboard/field-today";
import { FlowChart } from "@/components/dashboard/flow-chart";
import { SheenRoot } from "@/components/dashboard/glass";
import { Hello } from "@/components/dashboard/hello";
import { Queue } from "@/components/dashboard/queue";
import { DeskSplit, KmBars } from "@/components/dashboard/side-charts";
import { SlaCountdown } from "@/components/dashboard/sla-countdown";
import { SlaHealth } from "@/components/dashboard/sla-health";
import { StatTiles } from "@/components/dashboard/stat-tiles";
import { TeamNow } from "@/components/dashboard/team-now";
import { DeniedNotice } from "@/components/shell/denied-notice";
import { MyFollowUps } from "@/components/clients/client-phase2";

export const metadata: Metadata = {
  title: "Overview",
};

/* Each of these reads the session, so it streams in behind its own boundary. */

/** The greeting, in your own kit. */
async function ViewerHello() {
  const viewer = await getViewer();
  return <Hello name={viewer.name.split(" ")[0] ?? viewer.name} me={viewer.id} />;
}

/** Client follow-ups you own (CRM). */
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
  return <ActivityFeed events={events} index={8} />;
}

/** Field jobs today, while the workspace uses field work (Settings → Features). */
async function FieldPanel() {
  const viewer = await getViewer();
  return viewer.modules.field ? <FieldToday index={5} /> : null;
}

/** Kilometres this month: everyone's for admins, your own otherwise (row-level security). */
async function MonthKm() {
  const viewer = await getViewer();
  if (!viewer.workspace || !viewer.modules.field) return null;
  const m = await loadMileage(await createClient(), viewer.workspace.id, thisMonth());
  return <KmBars rows={(m?.people ?? []).map(({ id, name, km, trips }) => ({ id, name, km, trips }))} index={6} />;
}

/**
 * The Overview, in glass (2026-12-05): greeting + brief and SLA health, the
 * live SLA countdown, the headline figures, your tickets, then the flow and
 * the activity. On wide screens a rail beside it holds the day: follow-ups,
 * what's due today, the team, the desks, field jobs and kilometres.
 */
export default function DashboardPage() {
  return (
    <SheenRoot className="mx-auto max-w-[1600px]">
      <DeniedNotice />
      <div className="grid gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_372px]">
        <div className="min-w-0 space-y-4 @container/main sm:space-y-5">
          <div className="grid gap-4 sm:gap-5 @3xl/main:grid-cols-[minmax(0,1fr)_272px]">
            <Suspense fallback={<Hello />}>
              <ViewerHello />
            </Suspense>
            <SlaHealth index={1} />
          </div>

          {/* The SLA closest to breaking, counting down live */}
          <SlaCountdown index={2} />

          <StatTiles />

          <Queue index={6} />

          <FlowChart index={7} />

          <Suspense fallback={null}>
            <LatestActivity />
          </Suspense>
        </div>

        <aside aria-label="Your day" className="grid min-w-0 content-start gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-1">
          <Suspense fallback={null}>
            <ViewerFollowUps />
          </Suspense>
          <DueToday index={2} />
          <TeamNow index={3} />
          <DeskSplit index={4} />
          <Suspense fallback={null}>
            <FieldPanel />
          </Suspense>
          <Suspense fallback={null}>
            <MonthKm />
          </Suspense>
        </aside>
      </div>
    </SheenRoot>
  );
}
