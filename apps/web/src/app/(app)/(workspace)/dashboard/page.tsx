import type { Metadata } from "next";
import { Suspense } from "react";
import { today } from "@/lib/mock-data";
import { getViewer } from "@/lib/viewer";
import { AiAvatar } from "@/components/brand/ai-mark";
import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { FieldToday } from "@/components/dashboard/field-today";
import { FlowChart } from "@/components/dashboard/flow-chart";
import { Greeting } from "@/components/dashboard/greeting";
import { Queue } from "@/components/dashboard/queue";
import { DeskSplit, KmBars } from "@/components/dashboard/side-charts";
import { SlaCountdown } from "@/components/dashboard/sla-countdown";
import { StatTiles } from "@/components/dashboard/stat-tiles";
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
          <p className="eyebrow mb-3 text-ink-3">{today.long}</p>
          <Suspense fallback={<Greeting />}>
            <ViewerGreeting />
          </Suspense>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-2">
            <span className="font-semibold text-ink">Three tickets</span> need you today. One SLA is close to breaking.
          </p>
        </div>

        {/* Today's brief, written by Snaglist AI. A dark card with a hairline under its header. */}
        <aside className="drop-shadow-[0_18px_28px_rgb(10_33_28/0.28)]" aria-labelledby="brief-title">
          <div className="grain-dark overflow-hidden bg-forest-900 text-on-dark">
            <div
              aria-hidden="true"
              className="absolute inset-0 -z-10 bg-[radial-gradient(70%_120%_at_100%_0%,rgb(37_93_80/0.95),transparent_70%)]"
            />
            <div className="flex h-[52px] items-center gap-3 border-b border-on-dark/10 px-5">
              <AiAvatar size={30} thinking />
              <p id="brief-title" className="flex-1 text-[13px] font-semibold text-paper">
                Today&rsquo;s brief
              </p>
              <span className="print-label text-on-dark-3">Snaglist AI</span>
            </div>
            <p className="px-5 pt-4 pb-5 text-[14px] leading-relaxed text-on-dark">
              Volume is level with last week, but phone faults are a growing share of support work. Marula Hotel is the only SLA likely
              to slip today, and Jonah is already on the way.
            </p>
          </div>
        </aside>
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
          <ActivityFeed index={7} />
        </div>
        <div className="min-w-0 space-y-6 lg:space-y-7 xl:col-span-4">
          <DeskSplit index={6} />
          <FieldToday index={7} />
          <KmBars index={8} />
        </div>
      </div>
    </div>
  );
}
